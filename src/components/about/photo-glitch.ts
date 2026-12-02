/**
 * Pixel glitch between the /about photo and the avatar (spec §6; second round, owner 12-02), from the handoff's
 * framework-free reference (`.log/report/page - about/src/photo-glitch.ts`). A canvas over the two images: pixelation
 * rising to 32 px and back, two or three displaced strips and an orange / indigo colour split; the source switches
 * from one face to the other at the peak, and the last frame clears onto the new face (`data-face="avatar"` on the
 * container shows the avatar and its link).
 *
 * - Pointer (mouse, pen): to the avatar on `pointerenter`, back to the photo on `pointerleave`. Re-arms by itself.
 * - Keyboard: focus inside (the YouTube link) shows the avatar; focus leaving returns the photo.
 * - Touch: once, when the photo first scrolls into view, to the avatar, a short hold, and back; a tap toggles.
 * - Reduced motion: no glitch; the same triggers swap the two faces at once (and no scroll-in play).
 */

export interface GlitchOptions {
  durationMs?: number; // 300: the whole glitch, first frame to the clean one (owner, 12-02, round 4: was 500)
  blocks?: number[]; // pixel block size per frame (CSS px); 0 = clean frame (the last)
  peak?: number; // the frame where the source switches to the new face
  maxShift?: number; // strip shift at full intensity (CSS px)
  splitPx?: number; // colour-split offset at full intensity (CSS px)
  holdMs?: number; // touch scroll-in: how long the avatar stays
  colorA?: string;
  colorB?: string;
  /** Each glitch to the avatar. */
  onPlay?: () => void;
}

const DEFAULTS = {
  durationMs: 300,
  blocks: [8, 16, 24, 32, 24, 16, 8, 4, 0],
  peak: 4,
  maxShift: 45,
  splitPx: 14,
  holdMs: 1600,
  colorA: "#ff9a1f",
  colorB: "#4338ca",
};

type Face = "photo" | "avatar";

export function attachPhotoGlitch(
  container: HTMLElement,
  photo: HTMLImageElement,
  avatar: HTMLImageElement,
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

  let shown: Face = "photo"; // what the page shows once no glitch is running
  let want: Face = "photo"; // where the triggers asked to go
  let playing = false;
  let timer = 0;
  let hold = 0;
  const tints = new Map<string, HTMLCanvasElement>();

  const ready = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;

  const size = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(container.clientWidth * dpr);
    const h = Math.round(container.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      tints.clear(); // rebuilt at the new size
    }
    return { w, h, dpr };
  };

  // `img` with object-fit: cover into a w × h box, shifted `dx` sideways: the whole image scaled into a destination
  // that overflows the box (the canvas clips it). Not the source-rectangle form of `drawImage`: for a `srcset` image
  // `naturalWidth` is density-corrected (a 384w file in a 300px slot reports 300) while the source rectangle is read in
  // the file's pixels, so the crop came out as the top-left part of the face, zoomed (owner, 12-02, round 3).
  const drawCover = (
    c: CanvasRenderingContext2D,
    img: HTMLImageElement,
    w: number,
    h: number,
    dx = 0,
  ) => {
    const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const dw = img.naturalWidth * s;
    const dh = img.naturalHeight * s;
    c.drawImage(img, (w - dw) / 2 + dx, (h - dh) / 2, dw, dh);
  };

  const tint = (img: HTMLImageElement, w: number, h: number, color: string) => {
    const key = `${img === photo ? "p" : "a"}${color}`;
    const hit = tints.get(key);
    if (hit) return hit;
    const t = document.createElement("canvas");
    t.width = w;
    t.height = h;
    const tc = t.getContext("2d");
    if (tc) {
      drawCover(tc, img, w, h);
      tc.globalCompositeOperation = "source-atop";
      tc.fillStyle = color;
      tc.fillRect(0, 0, w, h);
    }
    tints.set(key, t);
    return t;
  };

  const clear = () => ctx.clearRect(0, 0, canvas.width, canvas.height);

  const setFace = (f: Face) => {
    shown = f;
    if (f === "avatar") container.dataset.face = "avatar";
    else delete container.dataset.face;
  };

  const frame = (i: number, from: HTMLImageElement, to: HTMLImageElement) => {
    const { w, h, dpr } = size();
    const block = o.blocks[i] ?? 0;
    const intensity = block / Math.max(...o.blocks);
    const base = i < o.peak ? from : to;
    const other = base === from ? to : from;
    clear();

    // 1) pixelation: draw small, scale up without smoothing
    const bw = Math.max(1, Math.ceil(w / (block * dpr)));
    const bh = Math.max(1, Math.ceil(h / (block * dpr)));
    small.width = bw;
    small.height = bh;
    sctx.imageSmoothingEnabled = true;
    drawCover(sctx, base, bw, bh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(small, 0, 0, bw, bh, 0, 0, w, h);

    // 2) colour split
    const off = o.splitPx * intensity * dpr;
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.35;
    ctx.drawImage(tint(base, w, h, o.colorA), off, 0);
    ctx.drawImage(tint(base, w, h, o.colorB), -off, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    // 3) displaced horizontal strips, sharp, from either face: the new one breaking in, or the old one left over
    const strips = 2 + Math.round(Math.random());
    for (let s = 0; s < strips; s++) {
      const sh = h * (0.04 + Math.random() * 0.12);
      const sy = Math.random() * (h - sh);
      const shift = (Math.random() - 0.5) * 2 * o.maxShift * intensity * dpr;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, sy, w, sh);
      ctx.clip();
      drawCover(ctx, Math.random() < 0.5 ? other : base, w, h, shift);
      ctx.restore();
    }
  };

  // After a glitch ends: the triggers may have changed their mind meanwhile.
  const settle = () => {
    if (want !== shown) run(want);
  };

  const run = (to: Face) => {
    const from = shown === "photo" ? photo : avatar;
    const next = to === "photo" ? photo : avatar;
    if (to === "avatar") o.onPlay?.();
    // No motion, or a face not loaded yet: swap at once.
    if (reduce.matches || !ready(from) || !ready(next)) {
      setFace(to);
      return;
    }
    playing = true;
    let i = 0;
    frame(i, from, next);
    // The last block is the clean frame, shown `durationMs` after the first.
    const frameMs = o.durationMs / (o.blocks.length - 1);
    timer = window.setInterval(() => {
      i += 1;
      if (i >= o.blocks.length - 1) {
        window.clearInterval(timer);
        setFace(to);
        clear(); // the last frame: the new face shows through
        playing = false;
        settle();
        return;
      }
      frame(i, from, next);
    }, frameMs);
  };

  const go = (f: Face) => {
    want = f;
    if (!playing && shown !== f) run(f);
  };

  const onEnter = (e: PointerEvent) => {
    if (e.pointerType !== "touch") go("avatar");
  };
  const onLeave = (e: PointerEvent) => {
    // Keyboard focus on the link keeps the avatar (a mouse click's focus does not).
    if (e.pointerType !== "touch" && !container.querySelector(":focus-visible"))
      go("photo");
  };
  const onFocusIn = () => go("avatar");
  const onFocusOut = (e: FocusEvent) => {
    if (
      !container.contains(e.relatedTarget as Node | null) &&
      !container.matches(":hover")
    )
      go("photo");
  };
  // Touch: a tap on the photo (not on the link) toggles the faces.
  const onClick = (e: MouseEvent) => {
    const touch =
      noHover.matches || ("pointerType" in e && e.pointerType === "touch");
    if (!touch || (e.target as Element).closest("a")) return;
    window.clearTimeout(hold);
    go(want === "avatar" ? "photo" : "avatar");
  };
  container.addEventListener("pointerenter", onEnter);
  container.addEventListener("pointerleave", onLeave);
  container.addEventListener("focusin", onFocusIn);
  container.addEventListener("focusout", onFocusOut);
  container.addEventListener("click", onClick);

  // Touch screens: once, when the photo first scrolls into view: to the avatar, a short hold, back.
  let io: IntersectionObserver | null = null;
  let introDone = false;
  const intro = () => {
    if (introDone || !ready(photo) || !ready(avatar)) return;
    introDone = true;
    go("avatar");
    hold = window.setTimeout(() => go("photo"), o.holdMs);
  };
  if (noHover.matches && !reduce.matches && "IntersectionObserver" in window) {
    io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io?.disconnect();
        // An image may still be loading: play once both are in.
        if (ready(photo) && ready(avatar)) intro();
        else {
          photo.addEventListener("load", intro);
          avatar.addEventListener("load", intro);
        }
      },
      { threshold: 0.6 },
    );
    io.observe(container);
  }

  return () => {
    window.clearInterval(timer);
    window.clearTimeout(hold);
    container.removeEventListener("pointerenter", onEnter);
    container.removeEventListener("pointerleave", onLeave);
    container.removeEventListener("focusin", onFocusIn);
    container.removeEventListener("focusout", onFocusOut);
    container.removeEventListener("click", onClick);
    photo.removeEventListener("load", intro);
    avatar.removeEventListener("load", intro);
    io?.disconnect();
    clear();
  };
}
