"use client";

import { useState, type ReactNode } from "react";
import type {
  ReplayCall,
  ReplayCase,
  ReplayDocument,
  ReplayDraft,
  ReplayFlag,
  ReplayRegion,
  ReplayTriage,
  SourceRef,
} from "@/lib/supplier-inbox/schema";
import {
  FIELD_LABEL,
  FLAG_LABEL,
  INTENT_LABEL,
  LANGUAGE_LABEL,
  RISK_LABEL,
  STAGE_LABEL,
  SUPPLIER_INBOX_COPY as C,
  TYPE_LABEL,
} from "./copy";
import {
  cap,
  count,
  duration,
  fieldValue,
  money,
  percent,
  usd,
} from "./format";

/**
 * The Supplier Inbox Copilot's stages as presentational components: each takes one object of the replay schema
 * (lib/supplier-inbox/schema.ts) and draws it. No fetching, no timers, no knowledge of where the object came from, so
 * the recorded replay (replay-app.tsx) and a later live page can feed them the same shapes, one stage at a time as
 * each arrives. The only state here is what the visitor points at (a field's region) and it never leaves the panel.
 */

// --- shared ------------------------------------------------------------------------------------------------------------

export function Chip({
  label,
  value,
  tone = "plain",
}: {
  label?: string;
  value: string;
  tone?: "plain" | "warn" | "danger";
}) {
  const toneClass = {
    plain: "border-border bg-muted/50",
    warn: "border-accent bg-accent/15",
    danger: "border-maroon-soft bg-maroon-soft/10 text-maroon-soft",
  }[tone];
  return (
    <span
      className={`inline-flex items-baseline gap-1 rounded-full border px-2.5 py-0.5 text-xs ${toneClass}`}
    >
      {label && <span className="text-muted-foreground">{label}</span>}
      <span className="font-medium">{value}</span>
    </span>
  );
}

/** "Answer key, not a run": shown on any stage whose source is "golden". */
export function GoldenNote({ children }: { children: ReactNode }) {
  return (
    <p className="border-accent bg-accent/15 mb-2 rounded border px-2 py-1 text-xs font-medium">
      {children}
    </p>
  );
}

export function Sources({ label, refs }: { label: string; refs: SourceRef[] }) {
  return (
    <p className="text-muted-foreground mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
      <span>{label}:</span>
      {refs.map((r) =>
        r.href ? (
          <a
            key={r.id}
            href={`${r.href}#page=${r.page ?? 1}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary font-medium hover:underline"
          >
            {r.label}
            {r.page !== null && `, p${r.page}`}
          </a>
        ) : (
          <span key={r.id} className="text-foreground/80">
            {r.label}
          </span>
        ),
      )}
    </p>
  );
}

/** One call in a line: target, time, pages, tokens, estimated cost. */
export function CallLine({ call }: { call: ReplayCall }) {
  const models =
    call.service === "content-understanding" && call.models.length
      ? ` (${call.models.join(", ")})`
      : "";
  const parts = [
    `${call.target}${models}`,
    duration(call.ms),
    call.pages > 0 && `${call.pages} ${call.pages === 1 ? "page" : "pages"}`,
    call.tokensIn + call.tokensOut > 0 &&
      `${count(call.tokensIn)} tokens in, ${count(call.tokensOut)} out`,
    call.costUsd !== null && `est. ${usd(call.costUsd)}`,
  ].filter(Boolean);
  return (
    <p className="text-muted-foreground mt-2 text-xs tabular-nums">
      {parts.join(" · ")}
    </p>
  );
}

// --- triage ------------------------------------------------------------------------------------------------------------

export function TriagePanel({
  triage: t,
  call,
}: {
  triage: ReplayTriage;
  call?: ReplayCall;
}) {
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        <Chip label="Type" value={TYPE_LABEL[t.type] ?? t.type} />
        <Chip label="Intent" value={INTENT_LABEL[t.intent] ?? t.intent} />
        <Chip label="Supplier" value={t.supplier ?? "None"} />
        <Chip
          label="Language"
          value={LANGUAGE_LABEL[t.language] ?? t.language}
        />
        <Chip
          label="Urgency"
          value={t.urgency}
          tone={t.urgency === "high" ? "warn" : "plain"}
        />
        {Object.entries(t.references).map(([k, v]) => (
          <Chip key={k} label={k === "po" ? "PO" : cap(k)} value={v} />
        ))}
        {t.type !== "noise" && (
          <Chip
            label="Sender"
            value={t.senderVerified ? "known supplier" : "not verified"}
            tone={t.senderVerified ? "plain" : "warn"}
          />
        )}
        {t.riskFlags.map((r) => (
          <Chip key={r} value={RISK_LABEL[r] ?? r} tone="danger" />
        ))}
      </div>
      {call && <CallLine call={call} />}
    </div>
  );
}

// --- one document: its page beside the fields read from it -------------------------------------------------------------

type Target = { id: string; region: ReplayRegion | null };

const pct = (n: number) => `${(n * 100).toFixed(2)}%`;

export function DocumentPanel({
  document: doc,
  call,
}: {
  document: ReplayDocument;
  call?: ReplayCall;
}) {
  // what the visitor points at (hover or focus) and what they pinned with a click; the page follows either
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [page, setPage] = useState(doc.pages[0]!.number);

  const changed = doc.priceRows.filter((r) => r.price2027 !== r.price2026);
  const targets: Target[] = [
    ...doc.fields.map((f) => ({ id: `f:${f.key}`, region: f.region })),
    ...doc.lineItems.map((li, i) => ({ id: `i:${i}`, region: li.region })),
    ...changed.map((r) => ({ id: `r:${r.sku}`, region: r.region })),
  ];
  const activeId = hover ?? pinned;
  const active = targets.find((t) => t.id === activeId)?.region ?? null;
  const shown =
    doc.pages.find((p) => p.number === (active?.page ?? page)) ?? doc.pages[0]!;
  const bind = (id: string) => ({
    active: activeId === id,
    pinned: pinned === id,
    onPoint: (on: boolean) => setHover(on ? id : null),
    onPin: () => {
      const region = targets.find((t) => t.id === id)?.region;
      if (region) setPage(region.page);
      setPinned((p) => (p === id ? null : id));
    },
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <figure className="min-w-0">
        <div className="border-border bg-muted/40 relative overflow-hidden rounded border">
          {/* A pre-sized WebP the exporter rendered, fetched only inside the open pop-up: the image optimiser would
              add a function call per page for nothing. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={shown.image}
            width={shown.width}
            height={shown.height}
            alt={C.pageOf(shown.number, doc.fileName)}
            loading="lazy"
            decoding="async"
            className="block h-auto w-full"
          />
          <div aria-hidden className="pointer-events-none absolute inset-0">
            {targets.map(
              (t) =>
                t.region?.page === shown.number && (
                  <span
                    key={t.id}
                    data-region={t.id}
                    data-active={t.id === activeId || undefined}
                    className={`absolute rounded-[2px] ${
                      t.id === activeId
                        ? "bg-accent/25 outline-accent outline-2 outline-offset-2"
                        : "outline-accent/45 outline-1 outline-dashed"
                    }`}
                    style={{
                      left: pct(t.region.x),
                      top: pct(t.region.y),
                      width: pct(t.region.w),
                      height: pct(t.region.h),
                    }}
                  />
                ),
            )}
          </div>
        </div>
        <figcaption className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          {doc.pages.length > 1 && (
            <span className="flex items-center gap-1">
              <span className="text-muted-foreground">{C.page}</span>
              {doc.pages.map((p) => (
                <button
                  key={p.number}
                  type="button"
                  aria-label={C.pageOf(p.number, doc.fileName)}
                  aria-pressed={p.number === shown.number}
                  onClick={() => {
                    setPinned(null);
                    setPage(p.number);
                  }}
                  className={`h-6 min-w-6 cursor-pointer rounded px-1.5 font-medium tabular-nums ${
                    p.number === shown.number
                      ? "bg-foreground text-background"
                      : "border-border hover:border-foreground/40 border"
                  }`}
                >
                  {p.number}
                </button>
              ))}
            </span>
          )}
          <a
            href={`${doc.href}#page=${shown.number}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary font-medium break-all hover:underline"
          >
            {C.openPdf}: {doc.fileName}
          </a>
        </figcaption>
      </figure>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip value={TYPE_LABEL[doc.kind] ?? doc.kind} />
          <Chip label="Read by" value={doc.analyzer} />
          {doc.format !== "digital" && (
            <Chip label="Format" value={doc.format} tone="warn" />
          )}
        </div>
        {doc.fields.length > 0 && (
          <>
            <h4 className="text-muted-foreground mt-3 text-xs font-medium uppercase">
              {C.fields}
            </h4>
            <p className="text-muted-foreground text-xs">{C.fieldsHint}</p>
            <ul className="mt-1 text-sm">
              {doc.fields.map((f) => (
                <li key={f.key}>
                  <Locate
                    {...bind(`f:${f.key}`)}
                    region={f.region}
                    className="grid w-full grid-cols-[6.5rem_minmax(0,1fr)_auto] items-baseline gap-x-3 rounded px-1.5 py-0.5 text-left"
                  >
                    <span className="text-muted-foreground">
                      {FIELD_LABEL[f.key] ?? f.key}
                    </span>
                    <span className="break-words">
                      {fieldValue(f.key, f.value)}
                    </span>
                    <Hint confidence={f.confidence} region={f.region} />
                  </Locate>
                </li>
              ))}
            </ul>
          </>
        )}
        {doc.lineItems.length > 0 && (
          <>
            <h4 className="text-muted-foreground mt-3 text-xs font-medium uppercase">
              {C.lineItems}
            </h4>
            <LocatedTable
              head={["SKU", "Description", "Qty", "Unit", "Amount"]}
              rows={doc.lineItems.map((li, i) => ({
                ...bind(`i:${i}`),
                key: `i:${i}`,
                region: li.region,
                cells: [
                  li.sku ?? "None",
                  li.description ?? "None",
                  li.qty === null ? "None" : count(li.qty),
                  li.unitPrice === null ? "None" : money(li.unitPrice),
                  li.amount === null ? "None" : money(li.amount),
                ],
              }))}
            />
          </>
        )}
        {doc.priceRows.length > 0 && (
          <>
            <h4 className="text-muted-foreground mt-3 text-xs font-medium uppercase">
              {C.priceRows(changed.length, doc.priceRows.length)}
            </h4>
            <LocatedTable
              head={["SKU", "Description", "2026", "2027", "Change"]}
              rows={changed.map((r) => ({
                ...bind(`r:${r.sku}`),
                key: `r:${r.sku}`,
                region: r.region,
                cells: [
                  r.sku,
                  r.description,
                  money(r.price2026),
                  money(r.price2027),
                  `+${(((r.price2027 - r.price2026) / r.price2026) * 100).toFixed(0)}%`,
                ],
              }))}
            />
          </>
        )}
        {call && <CallLine call={call} />}
      </div>
    </div>
  );
}

type Pointing = {
  active: boolean;
  pinned: boolean;
  onPoint: (on: boolean) => void;
  onPin: () => void;
};

/** A row that shows its region on the page: a button when the value was located, plain text when it was not. */
function Locate({
  region,
  active,
  pinned,
  onPoint,
  onPin,
  className,
  children,
}: Pointing & {
  region: ReplayRegion | null;
  className: string;
  children: ReactNode;
}) {
  if (!region) return <div className={className}>{children}</div>;
  return (
    <button
      type="button"
      aria-pressed={pinned}
      onMouseEnter={() => onPoint(true)}
      onMouseLeave={() => onPoint(false)}
      onFocus={() => onPoint(true)}
      onBlur={() => onPoint(false)}
      onClick={onPin}
      className={`${className} cursor-pointer ${active || pinned ? "bg-accent/15" : "hover:bg-muted/60"}`}
    >
      {children}
    </button>
  );
}

function Hint({
  confidence,
  region,
}: {
  confidence: number | null;
  region: ReplayRegion | null;
}) {
  const parts = [
    confidence !== null && `${percent(confidence)} ${C.confidence}`,
    region ? `p${region.page}` : C.notLocated,
  ].filter(Boolean);
  return (
    <span className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
      {parts.join(", ")}
    </span>
  );
}

function LocatedTable({
  head,
  rows,
}: {
  head: string[];
  rows: (Pointing & {
    key: string;
    region: ReplayRegion | null;
    cells: string[];
  })[];
}) {
  return (
    <div className="mt-1 overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-muted-foreground text-left">
            {head.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`py-1 pr-3 font-medium ${i >= 2 ? "text-right" : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.key}
              onMouseEnter={r.region ? () => r.onPoint(true) : undefined}
              onMouseLeave={r.region ? () => r.onPoint(false) : undefined}
              className={`border-border border-t ${r.active || r.pinned ? "bg-accent/15" : ""}`}
            >
              {r.cells.map((cell, i) => (
                <td
                  key={i}
                  className={`py-1 pr-3 ${i >= 2 ? "text-right tabular-nums" : ""} ${i === 1 ? "min-w-40" : "whitespace-nowrap"}`}
                >
                  {i === 0 && r.region ? (
                    // the keyboard's way to the same highlight the mouse gets from the row
                    <button
                      type="button"
                      aria-pressed={r.pinned}
                      onFocus={() => r.onPoint(true)}
                      onBlur={() => r.onPoint(false)}
                      onClick={r.onPin}
                      className="cursor-pointer font-medium underline decoration-dotted underline-offset-2"
                    >
                      {cell}
                    </button>
                  ) : (
                    cell
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- the case and its flags --------------------------------------------------------------------------------------------

export function CasePanel({ record: c }: { record: ReplayCase }) {
  return (
    <div>
      {c.source === "golden" && <GoldenNote>{C.golden.case}</GoldenNote>}
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm">{c.summary}</p>
        {c.created && (
          <Chip
            value={c.needsReview ? C.needsReview : C.noReview}
            tone={c.needsReview ? "warn" : "plain"}
          />
        )}
      </div>
      <div className="mt-2 space-y-2">
        {c.flags.length > 0 ? (
          c.flags.map((f, i) => <FlagBanner key={i} flag={f} />)
        ) : (
          <p className="text-muted-foreground text-xs">
            {c.created ? C.nothingToFlag : `${C.ignored} ${C.noCase}`}
          </p>
        )}
      </div>
    </div>
  );
}

function FlagBanner({ flag }: { flag: ReplayFlag }) {
  const danger = flag.type === "bank_detail_change";
  return (
    <div
      className={`rounded-md border px-3 py-2 ${danger ? "border-maroon-soft bg-maroon-soft/10" : "border-accent bg-accent/15"}`}
    >
      <p
        className={`text-xs font-semibold uppercase ${danger ? "text-maroon-soft" : ""}`}
      >
        {FLAG_LABEL[flag.type] ?? flag.type}
      </p>
      <p className="mt-0.5 text-sm font-medium">{flag.message}</p>
      <Sources label={C.evidence} refs={flag.evidence} />
    </div>
  );
}

// --- the drafted reply -------------------------------------------------------------------------------------------------

export type DraftDecision = "approved" | "rejected";

/**
 * The agent's draft and the person's call on it. Controlled: the owner of `decision` decides what a click means. On
 * this site it is local state and nothing else (nothing is sent, nothing is stored); the panel says so either way.
 */
export function DraftPanel({
  draft,
  decision,
  onDecide,
}: {
  draft: ReplayDraft;
  decision: DraftDecision | null;
  onDecide: (decision: DraftDecision | null) => void;
}) {
  return (
    <div>
      {draft.source === "golden" && <GoldenNote>{C.golden.draft}</GoldenNote>}
      <div className="border-border rounded-md border">
        <p className="border-border text-muted-foreground border-b px-3 py-1.5 text-xs">
          {C.draftTo[draft.to]}: {draft.recipient}
        </p>
        <p className="px-3 pt-2 text-sm font-semibold">{draft.subject}</p>
        <pre className="px-3 pt-1 pb-2 font-sans text-sm leading-relaxed whitespace-pre-wrap">
          {draft.body}
        </pre>
        {draft.citations.length > 0 && (
          <div className="border-border border-t px-3 pb-2">
            <Sources label={C.cites} refs={draft.citations} />
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {decision === null ? (
          <>
            <button
              type="button"
              onClick={() => onDecide("approved")}
              className="bg-foreground text-background cursor-pointer rounded-md px-4 py-1.5 text-sm font-medium"
            >
              {C.approve}
            </button>
            <button
              type="button"
              onClick={() => onDecide("rejected")}
              className="border-border hover:border-foreground/40 cursor-pointer rounded-md border px-4 py-1.5 text-sm font-medium"
            >
              {C.reject}
            </button>
            <span className="text-muted-foreground text-xs">{C.neverSent}</span>
          </>
        ) : (
          <button
            type="button"
            onClick={() => onDecide(null)}
            className="border-border hover:border-foreground/40 cursor-pointer rounded-md border px-3 py-1 text-sm font-medium"
          >
            {C.undo}
          </button>
        )}
      </div>
      {/* always in the tree, so a screen reader hears the outcome when it appears */}
      <div role="status" className="mt-2 text-sm">
        {decision === "approved" && (
          <p>
            <span className="font-medium">{C.approved}</span> {C.nextStep}{" "}
            {draft.nextStep}
          </p>
        )}
        {decision === "rejected" && <p className="font-medium">{C.rejected}</p>}
      </div>
    </div>
  );
}

// --- run details: one row per call -------------------------------------------------------------------------------------

export function RunDetails({ calls }: { calls: ReplayCall[] }) {
  if (!calls.length)
    return <p className="text-muted-foreground text-sm">{C.calls.none}</p>;
  const sum = (pick: (c: ReplayCall) => number) =>
    calls.reduce((n, c) => n + pick(c), 0);
  const priced = calls.every((c) => c.costUsd !== null);
  const num = "py-1 pr-3 text-right tabular-nums whitespace-nowrap";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-muted-foreground text-left">
            <th scope="col" className="py-1 pr-3 font-medium">
              {C.calls.step}
            </th>
            <th scope="col" className="py-1 pr-3 font-medium">
              {C.calls.target}
            </th>
            {[
              C.calls.time,
              C.calls.tokensIn,
              C.calls.tokensOut,
              C.calls.pages,
              C.calls.cost,
            ].map((h) => (
              <th
                key={h}
                scope="col"
                className="py-1 pr-3 text-right font-medium"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {calls.map((c) => (
            <tr key={`${c.stage}:${c.item}`} className="border-border border-t">
              <th
                scope="row"
                className="py-1 pr-3 text-left font-medium whitespace-nowrap"
              >
                {STAGE_LABEL[c.stage] ?? c.stage}
                {c.service === "content-understanding" && ` ${c.item}`}
              </th>
              <td className="py-1 pr-3">
                {c.target}
                {c.service === "content-understanding" &&
                  c.models.length > 0 && (
                    <span className="text-muted-foreground">
                      {" "}
                      ({c.models.join(", ")})
                    </span>
                  )}
              </td>
              <td className={num}>{duration(c.ms)}</td>
              <td className={num}>
                {count(c.tokensIn)}
                {c.tokensCached > 0 && (
                  <span className="text-muted-foreground">
                    {" "}
                    ({count(c.tokensCached)} {C.calls.cached})
                  </span>
                )}
              </td>
              <td className={num}>{count(c.tokensOut)}</td>
              <td className={num}>{c.pages || "–"}</td>
              <td className={num}>
                {c.costUsd === null ? "–" : usd(c.costUsd)}
              </td>
            </tr>
          ))}
        </tbody>
        {calls.length > 1 && (
          <tfoot>
            <tr className="border-foreground/40 border-t font-medium">
              <th scope="row" colSpan={2} className="py-1 pr-3 text-left">
                {C.calls.total}
              </th>
              <td className={num}>{duration(sum((c) => c.ms))}</td>
              <td className={num}>{count(sum((c) => c.tokensIn))}</td>
              <td className={num}>{count(sum((c) => c.tokensOut))}</td>
              <td className={num}>{sum((c) => c.pages) || "–"}</td>
              <td className={num}>
                {priced ? usd(sum((c) => c.costUsd ?? 0)) : "–"}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
