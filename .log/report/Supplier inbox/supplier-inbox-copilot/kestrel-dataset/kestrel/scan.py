"""Turn a digital PDF into an image-only PDF that looks scanned or photographed.

The output has no text layer, so it exercises OCR. All randomness is seeded,
so the same input always gives the same file.
"""
import io
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

DPI = 150


def rasterise(pdf_path, dpi=DPI):
    """Return one RGB PIL image per page. Uses PyMuPDF, or pdftoppm as a fallback."""
    try:
        import pymupdf
    except ImportError:
        pymupdf = None
    if pymupdf is not None:
        pages = []
        with pymupdf.open(str(pdf_path)) as doc:
            for page in doc:
                pix = page.get_pixmap(dpi=dpi, alpha=False)
                pages.append(Image.frombytes("RGB", (pix.width, pix.height), pix.samples))
        return pages
    if shutil.which("pdftoppm"):
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(["pdftoppm", "-r", str(dpi), "-png", str(pdf_path),
                            str(Path(tmp) / "p")], check=True)
            return [Image.open(p).convert("RGB").copy()
                    for p in sorted(Path(tmp).glob("p*.png"))]
    raise RuntimeError("Install PyMuPDF (pip install pymupdf) or poppler (pdftoppm) to make scans.")


def _noise(img, rng, sigma):
    a = np.asarray(img).astype(np.float32)
    a += rng.normal(0, sigma, a.shape).astype(np.float32)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), img.mode)


def scan_effect(img, angle=1.0, seed=0):
    """Flatbed scan: greyscale, slight skew, speckle, soft focus, paper tint."""
    rng = np.random.default_rng(seed)
    g = img.convert("L")
    g = g.rotate(angle, resample=Image.BICUBIC, expand=False, fillcolor=255)
    g = g.filter(ImageFilter.GaussianBlur(0.6))
    a = np.asarray(g).astype(np.float32)
    a = 255 - (255 - a) * 0.93            # toner slightly faded
    a = a * 0.965 + 4                     # paper is not pure white
    a += rng.normal(0, 5.0, a.shape)      # sensor noise
    specks = rng.random(a.shape) < 0.00025
    a[specks] = rng.uniform(40, 120, specks.sum())
    # a faint darker band down one edge, as from a book-style scanner lid
    h, w = a.shape
    band = np.linspace(0, 1, w)[None, :]
    a -= 10 * np.clip(1 - band * 14, 0, 1)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "L").convert("RGB")


def _perspective_coeffs(src, dst):
    """Coefficients for PIL's PERSPECTIVE transform mapping dst quad -> src quad."""
    m = []
    for (x, y), (u, v) in zip(dst, src):
        m.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        m.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    a = np.array(m, dtype=np.float64)
    b = np.array(src, dtype=np.float64).reshape(8)
    return np.linalg.solve(a, b).tolist()


def photo_effect(img, seed=0):
    """Phone photo of a printed page: desk background, perspective, uneven light."""
    rng = np.random.default_rng(seed)
    w, h = img.size
    pad = int(w * 0.07)
    cw, ch = w + 2 * pad, h + 2 * pad
    # warm the paper slightly before placing it
    page = np.asarray(img).astype(np.float32) * np.array([0.985, 0.975, 0.94])
    page = Image.fromarray(np.clip(page, 0, 255).astype(np.uint8), "RGB")

    src = [(0, 0), (w, 0), (w, h), (0, h)]
    dst = [(pad + w * 0.035, pad + h * 0.012), (pad + w * 0.985, pad - h * 0.006),
           (pad + w * 1.012, pad + h * 0.988), (pad - w * 0.012, pad + h * 1.006)]
    coeffs = _perspective_coeffs(src, dst)
    warped = page.transform((cw, ch), Image.PERSPECTIVE, coeffs, Image.BICUBIC,
                            fillcolor=(0, 0, 0))
    mask = Image.new("L", (w, h), 255).transform((cw, ch), Image.PERSPECTIVE, coeffs,
                                                 Image.BICUBIC, fillcolor=0)
    desk = np.zeros((ch, cw, 3), dtype=np.float32)
    desk[:] = (92, 70, 52)                                   # wooden desk
    desk += rng.normal(0, 6, desk.shape)
    desk += (np.sin(np.linspace(0, 60, ch))[:, None, None] * 5)   # grain
    canvas_img = Image.fromarray(np.clip(desk, 0, 255).astype(np.uint8), "RGB")
    canvas_img.paste(warped, (0, 0), mask)

    a = np.asarray(canvas_img).astype(np.float32)
    yy, xx = np.mgrid[0:ch, 0:cw]
    light = 1.06 - 0.26 * (xx / cw) * 0.7 - 0.18 * (yy / ch)   # light from top-left
    shadow = 1 - 0.10 * np.exp(-(((xx - cw * 0.78) / (cw * 0.22)) ** 2 +
                                 ((yy - ch * 0.72) / (ch * 0.25)) ** 2))
    a *= (light * shadow)[:, :, None]
    a += rng.normal(0, 3.5, a.shape)
    out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGB")
    return out.filter(ImageFilter.GaussianBlur(0.8))


def images_to_pdf(images, path, quality=72):
    """Write images as an image-only A4 PDF. Deterministic output."""
    c = canvas.Canvas(str(path), pagesize=A4, invariant=1)
    c.setTitle(Path(path).stem)
    pw, ph = A4
    for im in images:
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=quality)
        buf.seek(0)
        iw, ih = im.size
        s = min(pw / iw, ph / ih)
        c.drawImage(ImageReader(buf), (pw - iw * s) / 2, (ph - ih * s) / 2, iw * s, ih * s)
        c.showPage()
    c.save()


def make_scan(src_pdf, out_pdf, fmt, params):
    pages = rasterise(src_pdf)
    if fmt == "photo":
        pages = [photo_effect(p, seed=params.get("seed", 0) + i) for i, p in enumerate(pages)]
    else:
        pages = [scan_effect(p, angle=params.get("angle", 1.0), seed=params.get("seed", 0) + i)
                 for i, p in enumerate(pages)]
    images_to_pdf(pages, out_pdf)
