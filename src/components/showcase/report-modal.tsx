"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Modal, WhenOpened, useModalState } from "@/components/dialog/modal";
import { ga } from "@/lib/analytics";
import { External } from "./icons";
import s from "./showcase.module.css";

type Format = "powerbi" | "web";

const noSubscribe = () => () => {};

/**
 * The `#report` dialog (SPEC §4): a live report, created only when the dialog opens and kept mounted after. A report
 * with two formats (a JS report with its Power BI flavour) gets a "Power BI | Web report" switch in the header
 * (owner, 12-02); a Power BI report with known pages gets page tabs. A shared report link (the report's query keys,
 * or a view hash) opens it on arrival in the web format, where that state lives.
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
      // format moves nothing (owner, 12-02).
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
          {powerBi && (
            <a
              href={powerBi.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open the report in a new tab"
              aria-hidden={format !== "powerbi" || undefined}
              inert={format !== "powerbi"}
              className={`${s.iconLink} ${format === "powerbi" ? "" : s.slotOff}`}
            >
              <External />
            </a>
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
          mounts. */}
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
