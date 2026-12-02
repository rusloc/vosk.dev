/**
 * Pixel-glitch effect for the About photo.
 * Framework-free reference: wrap in a React/Vue/Svelte component as needed.
 *
 * Markup expected:
 *   <div class="photo">                      (position: relative; overflow: hidden; border-radius: 24px; cursor: crosshair)
 *     <img src="…" alt="Kirill Vosk, …" width="600" height="600">
 *     <canvas aria-hidden="true"></canvas>    (position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none)
 *   </div>
 *
 * Usage:
 *   const stop = attachPhotoGlitch(container, img, canvas);
 *   // later: stop();
 */

export interface GlitchOptions {
  frameMs?: number;          // default 55
  blocks?: number[];         // pixel block sizes per frame (CSS px); 0 = clean frame
  maxShift?: number;         // max sideways strip shift at full intensity (CSS px)
  splitPx?: number;          // colour-split offset at full intensity (CSS px)
  colorA?: string;           // first tint (accent)
  colorB?: string;           // second tint (link/indigo)
  onPlay?: () => void;       // e.g. analytics, once per play
}

const DEFAULTS: Required<Omit<GlitchOptions, "onPlay">> = {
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
  options: GlitchOptions = {}
): () => void {
  const o = { ...DEFAULTS, ...options };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const noHover = window.matchMedia("(hover: none)");
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};

  let playing = false;
  let armed = true;
  let timer = 0;
  let tintA: HTMLCanvasElement | null = null;
  let tintB: HTMLCanvasElement | null = null;
  const small = document.createElement("canvas");
  const sctx = small.getContext("2d")!;

  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(container.clientWidth * dpr);
    const h = Math.round(container.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      tintA = tintB = null; // rebuild tints at the new size
    }
    return { w, h, dpr };
  };

  // Draw the image with object-fit: cover into a target box
  const drawCover = (c: CanvasRenderingContext2D, w: number, h: number, dx = 0) => {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    const s = Math.max(w / iw, h / ih);
    const sw = w / s, sh = h / s;
    c.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, dx, 0, w, h);
  };

  const makeTint = (w: number, h: number, color: string) => {
    const t = document.createElement("canvas");
    t.width = w; t.height = h;
    const tc = t.getContext("2d")!;
    drawCover(tc, w, h);
    tc.globalCompositeOperation = "source-atop";
    tc.fillStyle = color;
    tc.fillRect(0, 0, w, h);
    return t;
  };

  const clear = () => ctx.clearRect(0, 0, canvas.width, canvas.height);

  const frame = (i: number) => {
    const { w, h, dpr } = size();
    const block = o.blocks[i];
    const intensity = 1 - i / (o.blocks.length - 1);
    clear();
    if (!block) return; // last frame: clean photo shows through

    // 1) pixelation: draw tiny, scale up without smoothing
    const bw = Math.max(1, Math.ceil(w / (block * dpr)));
    const bh = Math.max(1, Math.ceil(h / (block * dpr)));
    small.width = bw; small.height = bh;
    sctx.imageSmoothingEnabled = true;
    drawCover(sctx, bw, bh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, bw, bh, 0, 0, w, h);

    // 2) colour split
    if (!tintA) tintA = makeTint(w, h, o.colorA);
    if (!tintB) tintB = makeTint(w, h, o.colorB);
    const off = o.splitPx * intensity * dpr;
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.35;
    ctx.drawImage(tintA, off, 0);
    ctx.drawImage(tintB, -off, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // 3) displaced horizontal strips (taken from the sharp image)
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
    if (playing || !armed || reduce.matches || !img.complete || !img.naturalWidth) return;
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
  const onLeave = () => { armed = true; };

  container.addEventListener("pointerenter", onEnter);
  container.addEventListener("pointerleave", onLeave);

  // Touch devices: play once when the photo first scrolls into view
  let io: IntersectionObserver | null = null;
  if (noHover.matches && "IntersectionObserver" in window) {
    io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        play();
        io?.disconnect();
      }
    }, { threshold: 0.6 });
    io.observe(container);
  }

  return () => {
    window.clearInterval(timer);
    container.removeEventListener("pointerenter", onEnter);
    container.removeEventListener("pointerleave", onLeave);
    io?.disconnect();
    clear();
  };
}
