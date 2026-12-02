/**
 * Pixel glitch over the /about photo (spec §6), from the handoff's framework-free reference
 * (`.log/report/page - about/src/photo-glitch.ts`). A canvas over the image: pixelation 32 → 4 px, two or three
 * displaced strips and an orange / indigo colour split, intensity falling to 0, then the clean photo. Plays once per
 * `pointerenter` (re-arms on `pointerleave`); on a touch screen once, when the photo first scrolls into view. Nothing
 * under reduced motion.
 */

export interface GlitchOptions {
  frameMs?: number; // 55
  blocks?: number[]; // pixel block size per frame (CSS px); 0 = clean frame
  maxShift?: number; // strip shift at full intensity (CSS px)
  splitPx?: number; // colour-split offset at full intensity (CSS px)
  colorA?: string;
  colorB?: string;
  onPlay?: () => void;
}

const DEFAULTS = {
  frameMs: 55,
  blocks: [32, 24, 16, 12, 8, 6, 4, 0],
  maxShift: 45,
  splitPx: 14,
  colorA: "#ff9a1f",
  colorB: "#4338ca",
};

export function attachPhotoGlitch(
  container: HTMLElement,
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
  options: GlitchOptions = {},
): () => void {
  const o = { ...DEFAULTS, ...options };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const noHover = window.matchMedia("(hover: none)");
  const ctx = canvas.getContext("2d");
  const small = document.createElement("canvas");
  const sctx = small.getContext("2d");
  if (!ctx || !sctx) return () => {};

  let playing = false;
  let armed = true;
  let timer = 0;
  let tintA: HTMLCanvasElement | null = null;
  let tintB: HTMLCanvasElement | null = null;

  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(container.clientWidth * dpr);
    const h = Math.round(container.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      tintA = tintB = null; // rebuilt at the new size
    }
    return { w, h, dpr };
  };

  // The image with object-fit: cover into a w × h box, shifted `dx` sideways.
  const drawCover = (
    c: CanvasRenderingContext2D,
    w: number,
    h: number,
    dx = 0,
  ) => {
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s;
    const sh = h / s;
    c.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, dx, 0, w, h);
  };

  const makeTint = (w: number, h: number, color: string) => {
    const t = document.createElement("canvas");
    t.width = w;
    t.height = h;
    const tc = t.getContext("2d");
    if (!tc) return t;
    drawCover(tc, w, h);
    tc.globalCompositeOperation = "source-atop";
    tc.fillStyle = color;
    tc.fillRect(0, 0, w, h);
    return t;
  };

  const clear = () => ctx.clearRect(0, 0, canvas.width, canvas.height);

  const frame = (i: number) => {
    const { w, h, dpr } = size();
    const block = o.blocks[i] ?? 0;
    const intensity = 1 - i / (o.blocks.length - 1);
    clear();
    if (!block) return; // the last frame: the clean photo shows through

    // 1) pixelation: draw small, scale up without smoothing
    const bw = Math.max(1, Math.ceil(w / (block * dpr)));
    const bh = Math.max(1, Math.ceil(h / (block * dpr)));
    small.width = bw;
    small.height = bh;
    sctx.imageSmoothingEnabled = true;
    drawCover(sctx, bw, bh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, bw, bh, 0, 0, w, h);

    // 2) colour split
    tintA ??= makeTint(w, h, o.colorA);
    tintB ??= makeTint(w, h, o.colorB);
    const off = o.splitPx * intensity * dpr;
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.35;
    ctx.drawImage(tintA, off, 0);
    ctx.drawImage(tintB, -off, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // 3) displaced horizontal strips, from the sharp image
    const strips = 2 + Math.round(Math.random());
    for (let s = 0; s < strips; s++) {
      const sh = h * (0.04 + Math.random() * 0.12);
      const sy = Math.random() * (h - sh);
      const shift = (Math.random() - 0.5) * 2 * o.maxShift * intensity * dpr;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, sy, w, sh);
      ctx.clip();
      drawCover(ctx, w, h, shift);
      ctx.restore();
    }
  };

  const play = () => {
    if (
      playing ||
      !armed ||
      reduce.matches ||
      !img.complete ||
      !img.naturalWidth
    )
      return;
    playing = true;
    armed = false;
    o.onPlay?.();
    let i = 0;
    frame(i);
    timer = window.setInterval(() => {
      i += 1;
      if (i >= o.blocks.length) {
        window.clearInterval(timer);
        clear();
        playing = false;
        return;
      }
      frame(i);
    }, o.frameMs);
  };

  const onEnter = () => play();
  const onLeave = () => {
    armed = true;
  };
  container.addEventListener("pointerenter", onEnter);
  container.addEventListener("pointerleave", onLeave);

  // Touch screens: once, when the photo first scrolls into view.
  let io: IntersectionObserver | null = null;
  if (noHover.matches && "IntersectionObserver" in window) {
    io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        // The image may still be loading: try again once it is in.
        if (!img.complete || !img.naturalWidth) {
          img.addEventListener("load", play, { once: true });
        } else play();
        io?.disconnect();
      },
      { threshold: 0.6 },
    );
    io.observe(container);
  }

  return () => {
    window.clearInterval(timer);
    container.removeEventListener("pointerenter", onEnter);
    container.removeEventListener("pointerleave", onLeave);
    img.removeEventListener("load", play);
    io?.disconnect();
    clear();
  };
}
