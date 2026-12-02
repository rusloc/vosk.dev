"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  Replay,
  ReplayDocument,
  ReplayFlag,
  ReplaySample,
  SourceRef,
} from "@/lib/supplier-inbox/schema";
import {
  FIELD_LABEL,
  FLAG_LABEL,
  INTENT_LABEL,
  LANGUAGE_LABEL,
  RISK_LABEL,
  SUPPLIER_INBOX_COPY as C,
  TYPE_LABEL,
} from "./copy";

/**
 * The Supplier Inbox Copilot in the "Agent run" popup (SPEC § Page sections 4–5, compact; replay-only, owner 12-01).
 * "Run the pipeline": pick one of the eight sample emails and its four stages fill in one after another (triage, the
 * documents beside their PDF, the case record, the flags). "Ask the inbox": six suggested questions and their answers
 * with sources. Everything comes in as props from lib/supplier-inbox/replay.ts; nothing is fetched or sent.
 * The scoreboard (SPEC section 6) joins as a third tab once `replay.scoreboard` holds a real evaluation run.
 */
export function ReplayApp({ replay }: { replay: Replay }) {
  const [tab, setTab] = useState<"run" | "ask">("run");
  const tabs = [
    ["run", C.tabs.run],
    ["ask", C.tabs.ask],
  ] as const;

  return (
    <div className="bg-background flex h-full min-h-0 flex-col">
      <div className="border-border flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2 sm:px-4">
        <div role="tablist" aria-label={C.button} className="flex gap-1">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              id={`si-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={`si-panel-${key}`}
              onClick={() => setTab(key)}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium ${
                tab === key
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p
          className={`text-xs ${replay.source === "golden" ? "border-accent bg-accent/15 text-foreground rounded border px-2 py-1 font-medium" : "text-muted-foreground"}`}
        >
          {replay.source === "golden" ? C.goldenNote : C.recordedNote}{" "}
          <span className="font-normal">{C.syntheticNote}</span>
        </p>
      </div>
      <div
        role="tabpanel"
        id={`si-panel-${tab}`}
        aria-labelledby={`si-tab-${tab}`}
        className="min-h-0 flex-1"
      >
        {tab === "run" ? (
          <RunPanel samples={replay.samples} />
        ) : (
          <AskPanel questions={replay.questions} />
        )}
      </div>
    </div>
  );
}

// --- Run the pipeline --------------------------------------------------------------------------------------------------

const STEP_MS = 700;

function RunPanel({ samples }: { samples: ReplaySample[] }) {
  const [picked, setPicked] = useState(samples[0]!.emailId);
  // how many of the four stages are shown; `run` restarts the replay
  const [stage, setStage] = useState(0);
  const [run, setRun] = useState(0);
  const sample = samples.find((s) => s.emailId === picked)!;
  const steps = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const timers = reduced
      ? [setTimeout(() => setStage(4), 0)]
      : [1, 2, 3, 4].map((n) => setTimeout(() => setStage(n), n * STEP_MS));
    return () => timers.forEach(clearTimeout);
  }, [picked, run]);

  // After a pick or a replay the view follows the newest stage, so the flags are not left below the fold. Not on the
  // first open (run 0): a phone would scroll past the list before the visitor has picked anything.
  useEffect(() => {
    if (run === 0 || stage === 0) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    steps.current[stage - 1]?.scrollIntoView({
      block: "nearest",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [stage, run]);

  const start = (id: string) => {
    setStage(0);
    setPicked(id);
    setRun((r) => r + 1);
  };

  return (
    <div className="h-full overflow-auto lg:grid lg:grid-cols-[280px_1fr] lg:overflow-hidden">
      <nav
        aria-label={C.pick}
        className="border-border p-3 lg:overflow-auto lg:border-r"
      >
        <p className="text-muted-foreground px-1 pb-2 text-xs font-medium tracking-wide uppercase">
          {C.pick}
        </p>
        <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
          {samples.map((s) => (
            <li key={s.emailId}>
              <button
                type="button"
                aria-pressed={s.emailId === picked}
                onClick={() => start(s.emailId)}
                className={`w-full cursor-pointer rounded-md border px-3 py-2 text-left text-sm ${
                  s.emailId === picked
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-foreground/40"
                }`}
              >
                <span className="block font-medium">{s.title}</span>
                <span className="text-muted-foreground block text-xs">
                  {s.shows}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="space-y-3 p-3 sm:p-4 lg:overflow-auto">
        <EmailCard sample={sample} onReplay={() => start(sample.emailId)} />
        <Step
          n={1}
          shown={stage >= 1}
          anchor={(el) => {
            steps.current[0] = el;
          }}
        >
          <TriageStep sample={sample} />
        </Step>
        <Step
          n={2}
          shown={stage >= 2}
          anchor={(el) => {
            steps.current[1] = el;
          }}
        >
          {sample.documents.length ? (
            <div className="space-y-3">
              {sample.documents.map((d) => (
                <DocumentView key={d.id} doc={d} />
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">{C.noAttachment}</p>
          )}
        </Step>
        <Step
          n={3}
          shown={stage >= 3}
          anchor={(el) => {
            steps.current[2] = el;
          }}
        >
          <CaseStep sample={sample} />
        </Step>
        <Step
          n={4}
          shown={stage >= 4}
          anchor={(el) => {
            steps.current[3] = el;
          }}
        >
          <FlagsStep sample={sample} />
        </Step>
      </div>
    </div>
  );
}

function EmailCard({
  sample,
  onReplay,
}: {
  sample: ReplaySample;
  onReplay: () => void;
}) {
  const { email } = sample;
  return (
    <section className="border-border bg-background rounded-lg border p-3 sm:p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">{email.subject}</h3>
          <p className="text-muted-foreground text-xs">
            {C.from} {email.fromName} &lt;{email.fromAddress}&gt; ·{" "}
            {day(email.date)}
          </p>
        </div>
        <button
          type="button"
          onClick={onReplay}
          className="border-border hover:border-foreground/40 shrink-0 cursor-pointer rounded-md border px-3 py-1 text-sm font-medium"
        >
          {C.replay}
        </button>
      </div>
      <pre className="text-foreground/85 bg-muted/50 mt-2 max-h-36 overflow-auto rounded p-2 font-sans text-xs leading-relaxed whitespace-pre-wrap">
        {email.body}
      </pre>
    </section>
  );
}

function Step({
  n,
  shown,
  anchor,
  children,
}: {
  n: number;
  shown: boolean;
  anchor: (el: HTMLElement | null) => void;
  children: ReactNode;
}) {
  return (
    <section
      ref={anchor}
      aria-live="polite"
      className={`border-border rounded-lg border p-3 sm:p-4 ${shown ? "bg-background" : "bg-muted/40"}`}
    >
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span
          className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs ${shown ? "bg-foreground text-background" : "bg-border text-muted-foreground"}`}
        >
          {n}
        </span>
        {C.stages[n - 1]}
      </h3>
      <div className="mt-2">
        {shown ? (
          children
        ) : (
          <p className="text-muted-foreground text-sm">{C.waiting}</p>
        )}
      </div>
    </section>
  );
}

function Chip({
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

function TriageStep({ sample }: { sample: ReplaySample }) {
  const t = sample.triage;
  return (
    <div className="flex flex-wrap gap-1.5">
      <Chip label="Type" value={TYPE_LABEL[t.type] ?? t.type} />
      <Chip label="Intent" value={INTENT_LABEL[t.intent] ?? t.intent} />
      <Chip label="Supplier" value={t.supplier ?? "None"} />
      <Chip label="Language" value={LANGUAGE_LABEL[t.language] ?? t.language} />
      <Chip
        label="Urgency"
        value={t.urgency}
        tone={t.urgency === "high" ? "warn" : "plain"}
      />
      {Object.entries(t.references).map(([k, v]) => (
        <Chip key={k} label={k === "po" ? "PO" : cap(k)} value={v} />
      ))}
      <Chip
        label="Sender"
        value={t.senderVerified ? "known supplier" : "not verified"}
        tone={t.senderVerified ? "plain" : "warn"}
      />
      {t.riskFlags.map((r) => (
        <Chip key={r} value={RISK_LABEL[r] ?? r} tone="danger" />
      ))}
    </div>
  );
}

function DocumentView({ doc }: { doc: ReplayDocument }) {
  const changed = doc.priceRows.filter((r) => r.price2027 !== r.price2026);
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-4">
      {/* the attachment itself; a phone gets the link only (no inline PDF viewer there) */}
      <div className="border-border bg-muted/40 hidden h-[380px] overflow-hidden rounded border lg:block">
        <iframe
          src={`${doc.href}#page=1&view=FitH`}
          title={doc.fileName}
          className="h-full w-full border-0"
          loading="lazy"
        />
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip value={TYPE_LABEL[doc.kind] ?? doc.kind} />
          <Chip label="Read by" value={doc.analyzer} />
          {doc.format !== "digital" && (
            <Chip label="Format" value={doc.format} tone="warn" />
          )}
          <a
            href={`${doc.href}#page=1`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary ml-auto text-sm font-medium break-all hover:underline"
          >
            {C.openPdf}: {doc.fileName}
          </a>
        </div>
        <h4 className="text-muted-foreground mt-3 text-xs font-medium uppercase">
          {C.fields}
        </h4>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-sm">
          {doc.fields.map((f) => (
            <div key={f.key} className="contents">
              <dt className="text-muted-foreground">
                {FIELD_LABEL[f.key] ?? f.key}
              </dt>
              <dd className="min-w-0 break-words">
                {fieldValue(f.key, f.value)}
                {f.confidence !== null && (
                  <span
                    className={`ml-2 text-xs ${f.confidence < 0.8 ? "text-maroon-soft font-medium" : "text-muted-foreground"}`}
                  >
                    {Math.round(f.confidence * 100)}%
                    {f.page !== null && `, p${f.page}`}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {doc.lineItems.length > 0 && (
          <>
            <h4 className="text-muted-foreground mt-3 text-xs font-medium uppercase">
              {C.lineItems}
            </h4>
            <Table
              head={["SKU", "Description", "Qty", "Unit", "Amount"]}
              rows={doc.lineItems.map((li) => [
                li.sku,
                li.description,
                li.qty.toLocaleString("en-GB"),
                money(li.unitPrice),
                money(li.amount),
              ])}
            />
          </>
        )}
        {doc.priceRows.length > 0 && (
          <>
            <h4 className="text-muted-foreground mt-3 text-xs font-medium uppercase">
              {C.priceRows(changed.length, doc.priceRows.length)}
            </h4>
            <Table
              head={["SKU", "Description", "2026", "2027", "Change"]}
              rows={changed.map((r) => [
                r.sku,
                r.description,
                money(r.price2026),
                money(r.price2027),
                `+${(((r.price2027 - r.price2026) / r.price2026) * 100).toFixed(0)}%`,
              ])}
            />
          </>
        )}
      </div>
    </div>
  );
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="mt-1 overflow-x-auto">
      <table className="w-full text-xs">
        <thead>
          <tr className="text-muted-foreground text-left">
            {head.map((h, i) => (
              <th
                key={h}
                className={`py-1 pr-3 font-medium ${i >= 2 ? "text-right" : ""}`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-border border-t">
              {r.map((cell, i) => (
                <td
                  key={i}
                  className={`py-1 pr-3 ${i >= 2 ? "text-right tabular-nums" : ""} ${i === 1 ? "min-w-40" : "whitespace-nowrap"}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CaseStep({ sample }: { sample: ReplaySample }) {
  const c = sample.case;
  const record = {
    supplier: sample.triage.supplier,
    emails: [sample.emailId],
    documents: sample.documents.map((d) => d.id),
    flags: c.flags.map((f) => ({
      type: f.type,
      amount: f.amount,
      currency: f.currency,
      date: f.date,
      evidence: f.evidence.map((e) => e.id),
    })),
    summary: c.summary,
    needs_review: c.needsReview,
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm">{c.summary}</p>
        {c.created && (
          <Chip
            value={c.needsReview ? C.needsReview : C.noReview}
            tone={c.needsReview ? "warn" : "plain"}
          />
        )}
      </div>
      {c.created ? (
        <details className="mt-2">
          <summary className="text-muted-foreground cursor-pointer text-xs font-medium">
            {C.caseJson}
          </summary>
          <pre className="bg-muted/50 mt-1 overflow-x-auto rounded p-2 text-xs">
            {JSON.stringify(record, null, 2)}
          </pre>
        </details>
      ) : (
        <p className="text-muted-foreground mt-1 text-xs">{C.noCase}</p>
      )}
    </div>
  );
}

function FlagsStep({ sample }: { sample: ReplaySample }) {
  const { flags, created } = sample.case;
  if (!flags.length)
    return (
      <p className="border-border bg-muted/50 rounded-md border px-3 py-2 text-sm font-medium">
        {created ? C.nothingToFlag : C.ignored}
      </p>
    );
  return (
    <div className="space-y-2">
      {flags.map((f, i) => (
        <FlagBanner key={i} flag={f} />
      ))}
    </div>
  );
}

function FlagBanner({ flag }: { flag: ReplayFlag }) {
  const danger = flag.type === "bank_detail_change";
  return (
    <div
      role="status"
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

// --- Ask the inbox -----------------------------------------------------------------------------------------------------

const ANSWER_MS = 900;

function AskPanel({ questions }: { questions: Replay["questions"] }) {
  // the questions asked, in order, and which answers are out
  const [asked, setAsked] = useState<string[]>([]);
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [asked, answered]);

  const ask = (id: string) => {
    if (asked.includes(id)) return;
    setAsked((a) => [...a, id]);
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    timers.current.push(
      setTimeout(
        () => setAnswered((s) => new Set(s).add(id)),
        reduced ? 0 : ANSWER_MS,
      ),
    );
  };

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-3xl space-y-4 p-3 sm:p-4">
        <div>
          <p className="text-muted-foreground pb-2 text-xs font-medium tracking-wide uppercase">
            {C.ask}
          </p>
          <div className="flex flex-wrap gap-2">
            {questions.map((q) => (
              <button
                key={q.id}
                type="button"
                disabled={asked.includes(q.id)}
                onClick={() => ask(q.id)}
                className="border-border hover:border-foreground/40 cursor-pointer rounded-full border px-3 py-1.5 text-left text-sm disabled:cursor-default disabled:opacity-50"
              >
                {q.question}
              </button>
            ))}
          </div>
          <p className="text-muted-foreground mt-2 text-xs">{C.askNote}</p>
        </div>

        <ol className="space-y-3" aria-live="polite">
          {asked.map((id) => {
            const q = questions.find((x) => x.id === id)!;
            return (
              <li key={id} className="space-y-2">
                <p className="bg-foreground text-background ml-auto w-fit max-w-[85%] rounded-lg px-3 py-2 text-sm">
                  {q.question}
                </p>
                <div className="border-border bg-background max-w-[90%] rounded-lg border px-3 py-2 text-sm">
                  {answered.has(id) ? (
                    <>
                      <p>{q.answer}</p>
                      {q.citations.length > 0 && (
                        <Sources label={C.cites} refs={q.citations} />
                      )}
                    </>
                  ) : (
                    <p className="text-muted-foreground">{C.thinking}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <div ref={end} />
      </div>
    </div>
  );
}

// --- shared ------------------------------------------------------------------------------------------------------------

function Sources({ label, refs }: { label: string; refs: SourceRef[] }) {
  return (
    <p className="text-muted-foreground mt-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
      <span>{label}:</span>
      {refs.map((r) =>
        r.href ? (
          <a
            key={r.id}
            href={`${r.href}#page=1`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary font-medium hover:underline"
          >
            {r.label}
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

const MONEY_KEYS = new Set(["subtotal", "tax", "total"]);
const DATE_KEYS = new Set([
  "date",
  "due_date",
  "valid_until",
  "effective",
  "renewal_date",
]);

function fieldValue(key: string, v: string | number | boolean | null): string {
  if (v === null) return "None";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return MONEY_KEYS.has(key) ? money(v) : String(v);
  return DATE_KEYS.has(key) ? day(v) : v;
}

const money = (n: number) =>
  n.toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** "2026-11-20" or an ISO timestamp → "20 Nov 2026", read as written (no time zone shift). */
function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
