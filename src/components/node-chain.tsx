"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { ga } from "@/lib/analytics";
import { cn } from "@/lib/cn";
import type { HomeChainItem } from "@/lib/home-chain";
import styles from "./node-chain.module.css";

/*
 * The home hero's "What I build" chain (owner's design 12-06, `.log/report/landing node chart/`): a vertical chain of
 * nodes, a goo blob that flows to the hovered or focused item with a splash, an orange core dot, and a dotted bell
 * curve on the left that spans the page's background bars (`barsSelector`) and peaks at the open item. The open
 * item's bar lights up and the others dim.
 *
 * Each node sits on the vertical centre of its own background bar (owner, 12-07), so the chain is as tall as the bars
 * are: node i ↔ bar i. The bars are a fixed, viewport-centred column with a 12.5vh pitch (`home-backdrop.module.css`),
 * so the server render already spaces the nodes by that pitch in CSS (`--pitch`); an effect then measures the bars
 * and moves each node onto its bar's centre (a few px: the hero is centred between a nav and a footer of different
 * heights). Nodes never move when an item opens: the open row's title rises above its node and the detail lines drop
 * below it, the separator runs through the node, as in the design.
 *
 * First render is deterministic: nothing is open, positions are CSS, and the histogram is drawn only after the bars
 * are measured. The chain's box has a fixed CSS height, so measuring, opening an item or drawing the histogram never
 * moves the layout.
 */

const ROW = 60; // a closed row; its node is at the row's middle, level with the title
const STEP = 5; // histogram bar pitch
const SPREAD = 46; // bell curve sigma, px
const TYPE_SPEED = 12; // ms per typed character
const TYPE_DELAY = 260; // ms before typing starts
const REDUCE = "(prefers-reduced-motion: reduce)";
/** Fixed jitter so the curve looks hand-drawn, the same on every render. */
const NOISE = [
  0.62, 0.18, 0.8, 0.34, 0.51, 0.12, 0.7, 0.44, 0.26, 0.88, 0.39, 0.15, 0.66,
  0.54, 0.22, 0.76, 0.31, 0.58, 0.09, 0.72, 0.47, 0.28, 0.84,
];
const SPLASHES = [styles.sa, styles.sb, styles.sc, styles.sd];

type Hist = { top: number; height: number };
/** Measured: each bar's vertical centre and the histogram's box, in px from the chain's top. */
type Geo = { ys: number[]; hist: Hist };

const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
const sameGeo = (a: Geo, b: Geo) =>
  a.ys.length === b.ys.length &&
  a.ys.every((y, i) => near(y, b.ys[i] ?? NaN)) &&
  near(a.hist.top, b.hist.top) &&
  near(a.hist.height, b.hist.height);

export function NodeChain({
  label,
  items,
  barsSelector,
}: {
  label: string;
  items: HomeChainItem[];
  /** The page's background bars, one per item, in item order. */
  barsSelector: string;
}) {
  const [open, setOpen] = useState<number | null>(null);
  // Where the blob rests after the list is left: it fades out at the last open item instead of jumping.
  const [rest, setRest] = useState(0);
  const [geo, setGeo] = useState<Geo | null>(null);
  const chainRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/[^\w-]/g, "");
  const filterId = `vnc-goo-${uid}`;
  const labelId = `vnc-label-${uid}`;

  const count = items.length;
  /** Node i's centre as a CSS length: measured once the bars are, the bars' own pitch until then. */
  const y = (i: number) => {
    const m = geo?.ys[i];
    return m === undefined
      ? `calc(${ROW / 2}px + ${i} * var(--pitch))`
      : `${m.toFixed(2)}px`;
  };
  const blobAt = open ?? rest;

  // Put each node on its bar's centre and line the histogram up with the bars: top of the first to the bottom of the
  // last.
  useEffect(() => {
    const chain = chainRef.current;
    if (!chain) return;
    const measure = () => {
      if (chain.getClientRects().length === 0) return; // hidden below the breakpoint
      const c = chain.getBoundingClientRect();
      const rects = Array.from(
        document.querySelectorAll<HTMLElement>(barsSelector),
        (b) => b.getBoundingClientRect(),
      );
      const first = rects[0];
      const last = rects[rects.length - 1];
      const next: Geo = {
        ys: rects.map((r) => (r.top + r.bottom) / 2 - c.top),
        hist:
          first && last && last.bottom > first.top
            ? { top: first.top - c.top, height: last.bottom - first.top }
            : { top: 0, height: c.height },
      };
      setGeo((prev) => (prev && sameGeo(prev, next) ? prev : next));
    };
    measure();
    const ctrl = new AbortController();
    window.addEventListener("resize", measure, { signal: ctrl.signal });
    // The bars are `position: fixed`: on a window short enough to scroll, the nodes keep to them.
    window.addEventListener("scroll", measure, {
      signal: ctrl.signal,
      passive: true,
    });
    const ro = new ResizeObserver(measure);
    ro.observe(document.documentElement);
    void document.fonts?.ready.then(() => {
      if (!ctrl.signal.aborted) measure();
    });
    return () => {
      ctrl.abort();
      ro.disconnect();
    };
  }, [barsSelector]);

  // Light the open item's bar and dim the rest; idle bars carry no state.
  useEffect(() => {
    const bars = document.querySelectorAll<HTMLElement>(barsSelector);
    bars.forEach((b, i) => {
      if (open === null) delete b.dataset.state;
      else b.dataset.state = i === open ? "active" : "dim";
    });
  }, [open, barsSelector]);
  useEffect(
    () => () => {
      document
        .querySelectorAll<HTMLElement>(barsSelector)
        .forEach((b) => delete b.dataset.state);
    },
    [barsSelector],
  );

  const activate = (i: number) => {
    setOpen(i);
    setRest(i);
  };

  const hist = geo?.hist;
  const histBars = geo
    ? Array.from(
        { length: Math.max(1, Math.floor(geo.hist.height / STEP)) },
        (_, k) => {
          const by = geo.hist.top + k * STEP + 1;
          const mu = open === null ? null : (geo.ys[open] ?? 0);
          const g =
            mu === null ? 0 : Math.exp(-((by - mu) ** 2) / (2 * SPREAD ** 2));
          const jitter = 0.86 + 0.28 * (NOISE[k % NOISE.length] ?? 0.5);
          return {
            top: k * STEP + 1,
            width: (4 + 72 * g * jitter).toFixed(1),
            opacity: (0.28 + 0.72 * g).toFixed(2),
            delay: (
              Math.abs(by - (mu ?? geo.ys[blobAt] ?? 0)) * 0.0016
            ).toFixed(3),
          };
        },
      )
    : [];

  // From the first node's centre to the last one's, plus half a row above and below.
  const chainH = `calc(${count - 1} * var(--pitch) + ${ROW}px)`;

  return (
    <section
      aria-labelledby={labelId}
      className={cn(styles.root, open !== null && styles.isOpen)}
      style={{ "--y0": y(0) } as CSSProperties}
    >
      <p id={labelId} className={styles.label}>
        {label}
      </p>
      <div ref={chainRef} className={styles.chain} style={{ height: chainH }}>
        <svg width="0" height="0" aria-hidden="true" className={styles.defs}>
          <defs>
            <filter id={filterId}>
              <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="b" />
              <feColorMatrix
                in="b"
                mode="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 24 -10"
                result="g"
              />
              <feComposite in="SourceGraphic" in2="g" operator="atop" />
            </filter>
          </defs>
        </svg>

        {hist && (
          <div
            aria-hidden="true"
            className={styles.hist}
            style={{ top: hist.top, height: hist.height }}
          >
            {histBars.map((b) => (
              <span
                key={b.top}
                className={styles.bar}
                style={{
                  top: b.top,
                  width: `${b.width}px`,
                  opacity: b.opacity,
                  transitionDelay: `${b.delay}s`,
                }}
              />
            ))}
          </div>
        )}

        <div
          aria-hidden="true"
          className={styles.goo}
          style={{
            height: `calc(${chainH} + 40px)`,
            filter: `url(#${filterId})`,
          }}
        >
          <div className={styles.gooIn} style={{ height: chainH }}>
            {items.map((it, i) => (
              <span
                key={it.id}
                className={styles.node}
                style={{ top: `calc(${y(i)} - 9px)` }}
              />
            ))}
            {open !== null &&
              SPLASHES.map((cls) => (
                <span
                  key={`${open}-${cls}`}
                  className={cn(styles.splash, cls)}
                  style={{ top: `calc(${y(open)} - 6px)` }}
                />
              ))}
            <span
              className={cn(styles.blob, styles.b3)}
              style={{ top: `calc(${y(blobAt)} - 7px)` }}
            />
            <span
              className={cn(styles.blob, styles.b2)}
              style={{ top: `calc(${y(blobAt)} - 11px)` }}
            />
            <span
              className={cn(styles.blob, styles.b1)}
              style={{ top: `calc(${y(blobAt)} - 18px)` }}
            />
          </div>
        </div>
        <span
          aria-hidden="true"
          className={styles.core}
          style={{ top: `calc(${y(blobAt)} - 6px)` }}
        />

        <ul
          className={styles.list}
          onMouseLeave={() => setOpen(null)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setOpen(null);
          }}
        >
          {items.map((it, i) => {
            const isOpen = i === open;
            return (
              <li
                key={it.id}
                className={cn(styles.row, isOpen && styles.rowOpen)}
                style={{ "--y": y(i) } as CSSProperties}
                onMouseEnter={() => activate(i)}
              >
                <span aria-hidden="true" className={styles.sep} />
                <Link
                  href={it.href}
                  className={styles.btn}
                  onFocus={() => activate(i)}
                  {...ga("cta_click", it.id, "services")}
                >
                  <span className={styles.head}>
                    <span aria-hidden="true" className={styles.num}>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className={styles.title}>{it.title}</span>
                  </span>
                  <span className={styles.sub}>{it.sub}</span>
                  {/* The full text for screen readers, always present, so the link's name never changes mid-typing. */}
                  <span className="sr-only">{` — ${it.lines.join("; ")}`}</span>
                  {isOpen && <TypedLines lines={it.lines} />}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/**
 * The open item's detail lines, typed out once per opening (it mounts with the item). Never rendered on the server:
 * nothing is open there, so reading `matchMedia` in the state initialiser is hydration-safe.
 */
function TypedLines({ lines }: { lines: string[] }) {
  const texts = lines.map((l) => `› ${l}`);
  const total = texts.reduce((n, t) => n + t.length, 0);
  const [reveal, setReveal] = useState(() =>
    window.matchMedia(REDUCE).matches ? total : 0,
  );

  useEffect(() => {
    if (window.matchMedia(REDUCE).matches) return;
    let tick: number | undefined;
    const wait = window.setTimeout(() => {
      let r = 0;
      tick = window.setInterval(() => {
        r += 1;
        setReveal(r);
        if (r >= total) window.clearInterval(tick);
      }, TYPE_SPEED);
    }, TYPE_DELAY);
    return () => {
      window.clearTimeout(wait);
      window.clearInterval(tick);
    };
  }, [total]);

  // Where each line starts in the typed sequence.
  const starts = texts.map((_, li) =>
    texts.slice(0, li).reduce((n, t) => n + t.length, 0),
  );
  return (
    <span aria-hidden="true" className={styles.lines}>
      {texts.map((t, li) => {
        const off = starts[li] ?? 0;
        const shown = Math.max(0, Math.min(t.length, reveal - off));
        const typing = reveal >= off && reveal < off + t.length;
        const caret = typing || (reveal >= total && li === texts.length - 1);
        return (
          <span key={li} className={styles.line}>
            {t.slice(0, shown)}
            {caret && <span className={styles.caret} />}
          </span>
        );
      })}
    </span>
  );
}
