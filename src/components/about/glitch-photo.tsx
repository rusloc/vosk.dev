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

/**
 * The /about photo: the selfie, with the avatar stacked under a canvas. Hover (or focus, or a tap) glitches to the avatar
 * and back in 0.3 s (`photo-glitch.ts`); the avatar shows the YouTube pill at its foot when `youtube` is set. Without JS: the selfie alone,
 * the link still reachable by keyboard. Both images fill one square box, so nothing shifts (CLS 0).
 */
export function GlitchPhoto({
  src,
  alt,
  width,
  height,
  avatar,
  youtube,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  avatar: string;
  youtube?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const av = useRef<HTMLImageElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!box.current || !img.current || !av.current || !canvas.current) return;
    const css = getComputedStyle(box.current);
    // The tints follow the page tokens; the module's own defaults are the same colours.
    const a = css.getPropertyValue("--c-accent").trim();
    const b = css.getPropertyValue("--c-link").trim();
    return attachPhotoGlitch(
      box.current,
      img.current,
      av.current,
      canvas.current,
      {
        ...(a ? { colorA: a } : {}),
        ...(b ? { colorB: b } : {}),
        onPlay: trackOnce,
      },
    );
  }, []);

  const sizes = "(min-width: 1024px) 300px, (min-width: 640px) 220px, 160px";
  return (
    <div ref={box} className={s.photo}>
      <Image
        ref={img}
        src={src}
        alt={alt}
        width={width}
        height={height}
        sizes={sizes}
        preload
        fetchPriority="high"
        className={s.photoImg}
      />
      <Image
        ref={av}
        src={avatar}
        alt=""
        aria-hidden="true"
        width={width}
        height={height}
        sizes={sizes}
        loading="eager"
        fetchPriority="low"
        className={`${s.photoImg} ${s.avatarImg}`}
      />
      <canvas ref={canvas} aria-hidden="true" className={s.photoCanvas} />
      {youtube ? (
        <a
          href={youtube}
          target="_blank"
          rel="me noopener noreferrer"
          className={s.yt}
        >
          {/* The YouTube mark: the red rounded play button. */}
          <svg width="22" height="16" viewBox="0 0 28 20" aria-hidden="true">
            <path
              fill="#FF0000"
              d="M27.4 3.1A3.5 3.5 0 0 0 24.9.6C22.7 0 14 0 14 0S5.3 0 3.1.6A3.5 3.5 0 0 0 .6 3.1C0 5.3 0 10 0 10s0 4.7.6 6.9a3.5 3.5 0 0 0 2.5 2.5C5.3 20 14 20 14 20s8.7 0 10.9-.6a3.5 3.5 0 0 0 2.5-2.5C28 14.7 28 10 28 10s0-4.7-.6-6.9z"
            />
            <path fill="#fff" d="M11.2 14.3 18.5 10l-7.3-4.3z" />
          </svg>
          YouTube
        </a>
      ) : null}
    </div>
  );
}
