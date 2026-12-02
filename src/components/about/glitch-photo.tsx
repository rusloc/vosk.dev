"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { trackEvent } from "@/components/analytics";
import { attachPhotoGlitch } from "./photo-glitch";
import s from "./about.module.css";

const SEEN_KEY = "vosk.photoGlitch";

/** `photo_glitch` once per session (spec §11), to see whether anyone finds it. Sent only after consent, like every event. */
function trackOnce() {
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return;
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    return;
  }
  trackEvent("photo_glitch");
}

/** The /about photo with its hover glitch (`photo-glitch.ts`) on a canvas overlay; the image alone without JS. */
export function GlitchPhoto({
  src,
  alt,
  width,
  height,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!box.current || !img.current || !canvas.current) return;
    const css = getComputedStyle(box.current);
    // The tints follow the page tokens; the module's own defaults are the same colours.
    const a = css.getPropertyValue("--c-accent").trim();
    const b = css.getPropertyValue("--c-link").trim();
    return attachPhotoGlitch(box.current, img.current, canvas.current, {
      ...(a ? { colorA: a } : {}),
      ...(b ? { colorB: b } : {}),
      onPlay: trackOnce,
    });
  }, []);

  return (
    <div ref={box} className={s.photo}>
      <Image
        ref={img}
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes="(min-width: 1024px) 300px, (min-width: 640px) 220px, 160px"
        preload
        fetchPriority="high"
        className={s.photoImg}
      />
      <canvas ref={canvas} aria-hidden="true" className={s.photoCanvas} />
    </div>
  );
}
