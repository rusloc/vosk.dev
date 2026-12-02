"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import { Modal, WhenOpened, useModalState } from "@/components/dialog/modal";
import { ga, type GaAttrs } from "@/lib/analytics";
import { FullscreenIcon } from "./icons";
import s from "./showcase.module.css";

type Format = "powerbi" | "web";

const noSubscribe = () => () => {};

/**
 * The `#report` dialog (SPEC §4): a live report, created only when the dialog opens and kept mounted after. A report
 * with two formats (a JS report with its Power BI flavour) gets a "Power BI | Web report" switch in the header
 * (owner, 12-02); a Power BI report with known pages gets page tabs. A shared report link (the report's query keys,
 * or a view hash) opens it on arrival in the web format, where that state lives.
 *
 * "Fullscreen" (owner, 12-02, round 5): the Fullscreen API on the stage that holds the report (`.reportStage`: the frame,
 * with a slim bar of the title and "Exit fullscreen" shown only in fullscreen), so whichever format is shown fills the
 * screen. Escape, the button and closing the dialog end it. Where element fullscreen is not offered
 * (`document.fullscreenEnabled` false: iPhone Safari) the button is not drawn: under 640 px the pop-up already fills
 * the screen.
 */
export function ReportModal({
  id,
  title,
  sub,
  powerBi,
  web,
  defaultFormat,
  arrival,
  pages = [],
  footer,
  phoneNote,
  slug,
}: {
  id: string;
  title: string;
  /** The line beside the title, per format ("Live Power BI report · synthetic data"). */
  sub: Record<Format, string>;
  powerBi?: { embedUrl: string; href: string };
  /** The web flavour, server-rendered (a lazy client component: nothing loads before the dialog opens). */
  web?: ReactNode;
  defaultFormat: Format;
  arrival?: { hashes?: readonly string[]; query?: readonly string[] };
  pages?: readonly { label: string; key: string }[];
  footer: ReactNode;
  /** "Best on a larger screen" above the report on phones. */
  phoneNote: string;
  /** The item, for the switch's and the tabs' click events (`report_format`, `report_tab`). */
  slug: string;
}) {
  // A shared link lands in the web report, where its state lives. Read after hydration (the server has no URL).
  const arrived = useSyncExternalStore(
    noSubscribe,
    () => {
      const q = new URLSearchParams(window.location.search);
      return (
        !!arrival?.hashes?.includes(window.location.hash) ||
        !!arrival?.query?.some((k) => q.has(k))
      );
    },
    () => false,
  );
  const [picked, setPicked] = useState<Format | null>(null);
  const both = !!powerBi && !!web;
  const format: Format =
    picked ?? (arrived && web ? "web" : powerBi ? defaultFormat : "web");
  const [page, setPage] = useState(pages[0]?.key);
  const stage = useRef<HTMLDivElement>(null);
  const headerButton = useRef<HTMLButtonElement>(null);
  const barButton = useRef<HTMLButtonElement>(null);
  const full = useFullscreen(stage, headerButton, barButton);

  return (
    <Modal
      id={id}
      maxWidth={1240}
      alsoOpenOn={arrival}
      bodyClassName={s.reportBody}
      title={
        <>
          <span className={s.liveDot} aria-hidden="true" />
          <span className={s.titleText}>{title}</span>
          <span className={`${s.titleSub} ${s.reportTitleSub}`}>
            {sub[format]}
          </span>
        </>
      }
      // Every slot is drawn from the first frame; one that does not apply to the shown format is hidden, so switching
      // format moves nothing (owner, 12-02). No open-in-new-tab button (owner, 12-02, round 4).
      headerExtra={
        <div className={s.headerTools}>
          {both && (
            <div role="tablist" aria-label="Report format" className={s.tabs}>
              {(["powerbi", "web"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  role="tab"
                  aria-selected={format === f}
                  className={s.tab}
                  onClick={() => setPicked(f)}
                  {...ga("report_format", slug, f)}
                >
                  {f === "powerbi" ? "Power BI" : "Web report"}
                </button>
              ))}
            </div>
          )}
          {pages.length > 1 && (
            <div
              role="tablist"
              aria-label="Report pages"
              aria-hidden={format !== "powerbi" || undefined}
              inert={format !== "powerbi"}
              className={`${s.tabs} ${format === "powerbi" ? "" : s.slotOff}`}
            >
              {pages.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  role="tab"
                  aria-selected={page === p.key}
                  className={s.tab}
                  onClick={() => setPage(p.key)}
                  {...ga("report_tab", slug, p.label)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          )}
          {full.can && (
            <FullscreenButton
              on={full.on}
              onToggle={full.toggle}
              buttonRef={headerButton}
              track={ga("report_fullscreen", slug, format)}
            />
          )}
        </div>
      }
      footer={footer}
    >
      <p className={s.phoneNote}>
        <span>{phoneNote}</span>
        {format === "powerbi" && powerBi && (
          <a
            href={powerBi.href}
            target="_blank"
            rel="noopener noreferrer"
            className={s.link}
          >
            Open in new tab
          </a>
        )}
      </p>
      {/* The 16:9 box is drawn with the dialog, so the dialog does not grow (and its header jump) when the report
          mounts. The stage around it is what goes fullscreen; its bar shows only then. */}
      <div ref={stage} className={s.reportStage}>
        {full.can && (
          <div className={s.stageBar}>
            <span className={s.titleText}>{title}</span>
            <FullscreenButton
              on={full.on}
              onToggle={full.toggle}
              buttonRef={barButton}
            />
          </div>
        )}
        <div className={s.frame}>
          <WhenOpened>
            <Frames
              format={format}
              title={title}
              src={
                powerBi &&
                (page
                  ? `${powerBi.embedUrl}${powerBi.embedUrl.includes("?") ? "&" : "?"}pageName=${encodeURIComponent(page)}`
                  : powerBi.embedUrl)
              }
              web={web}
            />
          </WhenOpened>
        </div>
      </div>
    </Modal>
  );
}

/** Each format mounts the first time it is shown and stays (switching back is instant). */
function Frames({
  format,
  title,
  src,
  web,
}: {
  format: Format;
  title: string;
  src?: string;
  web?: ReactNode;
}) {
  const { open } = useModalState();
  // a dialog closed while its report is fullscreen (Back) takes the fullscreen with it
  useEffect(() => {
    if (!open && document.fullscreenElement) void document.exitFullscreen();
  }, [open]);
  const [seen, setSeen] = useState<Record<Format, boolean>>({
    powerbi: format === "powerbi",
    web: format === "web",
  });
  if (!seen[format]) setSeen({ ...seen, [format]: true });
  return (
    <>
      {src && seen.powerbi && (
        <div className={s.layer} hidden={format !== "powerbi"}>
          <iframe
            src={src}
            title={`Interactive ${title} report`}
            allowFullScreen
          />
        </div>
      )}
      {web && seen.web && (
        <div className={s.layer} hidden={format !== "web"}>
          {/* closed: still mounted, so the report keeps its state */}
          <div className={s.frameFill} data-open={open || undefined}>
            {web}
          </div>
        </div>
      )}
    </>
  );
}

const fullscreenEnabled = () => document.fullscreenEnabled;
const onServer = () => true;

/**
 * `stage` fullscreen or not. `can`: element fullscreen is offered (not on iPhone Safari); true on the server, as the
 * dialog only opens after hydration. Focus goes to the bar's button on the way in and back to the header's on the way
 * out.
 */
function useFullscreen(
  stage: RefObject<HTMLDivElement | null>,
  headerButton: RefObject<HTMLButtonElement | null>,
  barButton: RefObject<HTMLButtonElement | null>,
): { can: boolean; on: boolean; toggle: () => void } {
  const can = useSyncExternalStore(noSubscribe, fullscreenEnabled, onServer);
  const [on, setOn] = useState(false);

  useEffect(() => {
    const ours = () =>
      !!stage.current && document.fullscreenElement === stage.current;
    // When it last ended: a browser that ends it on Escape and then passes the key on must not close the dialog too.
    let endedAt = -Infinity;
    const onChange = () => {
      const now = ours();
      setOn(now);
      if (now) barButton.current?.focus();
      else {
        endedAt = performance.now();
        const focused = document.activeElement;
        if (
          !focused ||
          focused === document.body ||
          stage.current?.contains(focused)
        )
          headerButton.current?.focus();
      }
    };
    // Escape ends the fullscreen, not the dialog: the prevented default tells the Modal the key is dealt with.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const now = ours();
      if (!now && performance.now() - endedAt > 500) return;
      e.preventDefault();
      if (now) void document.exitFullscreen();
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("keydown", onKey);
    };
  }, [stage, headerButton, barButton]);

  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stage.current?.requestFullscreen().catch(() => {});
  };
  return { can, on, toggle };
}

/** "Fullscreen" / "Exit fullscreen": both labels share one grid cell, so the button keeps its width (no header jump). */
function FullscreenButton({
  on,
  onToggle,
  buttonRef,
  track,
}: {
  on: boolean;
  onToggle: () => void;
  buttonRef: RefObject<HTMLButtonElement | null>;
  track?: GaAttrs;
}) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`${s.tab} ${s.fullscreen}`}
      onClick={onToggle}
      {...track}
    >
      <FullscreenIcon exit={on} />
      <span className={s.fullscreenLabel}>
        <span className={on ? s.slotOff : undefined} aria-hidden={on}>
          Fullscreen
        </span>
        <span className={on ? undefined : s.slotOff} aria-hidden={!on}>
          Exit fullscreen
        </span>
      </span>
    </button>
  );
}
