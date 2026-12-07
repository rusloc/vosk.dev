"use client";

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type {
  Replay,
  ReplayCall,
  ReplayEmail,
  ReplayRun,
} from "@/lib/supplier-inbox/schema";
import {
  GATE_LABEL,
  RISK_LABEL,
  STAGE_LABEL,
  SUPPLIER_INBOX_COPY as C,
  TYPE_LABEL,
} from "./copy";
import { count, day, duration, usd } from "./format";
import {
  CasePanel,
  Chip,
  DocumentPanel,
  DraftPanel,
  GoldenNote,
  RunDetails,
  Sources,
  TriagePanel,
  type DraftDecision,
} from "./stages";

/**
 * The Supplier Inbox Copilot in the "Agent run" pop-up: the client click-through of the 12-03 plan (§ 1a), replayed
 * from recorded runs. "Inbox": the 30-email mailbox, the eight guided-tour samples first; an email opens into its
 * stages, one after another: triage with its real timing, each PDF page beside the fields read from it, the flags, the
 * drafted reply (Approve / Reject change this screen only) and one row per call. "Ask the inbox": six questions.
 * "Run": the totals and the pipeline's own checks.
 *
 * This file is the replay's shell: selection, the staged reveal, the tabs. What each stage looks like lives in
 * stages.tsx, which knows nothing of replays. Everything comes in as props; nothing is fetched or sent.
 */
export function ReplayApp({
  replay,
  videoUrl = null,
}: {
  replay: Replay;
  /** The owner's recorded walkthrough; null draws nothing (lib/supplier-inbox/config.ts). */
  videoUrl?: string | null;
}) {
  const tabs = [
    ["inbox", C.tabs.inbox],
    ["ask", C.tabs.ask],
    ["run", C.tabs.run],
  ] as const;
  type Tab = (typeof tabs)[number][0];
  const [tab, setTab] = useState<Tab>("inbox");
  // Approve / Reject per email: this screen's state and nothing else. Kept here so it survives a tab switch.
  const [decisions, setDecisions] = useState<Record<string, DraftDecision>>({});
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  // the tablist pattern: arrows move between tabs, Tab leaves into the panel
  const onTabKey = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = tabs.findIndex(([key]) => key === tab);
    const next = tabs[(i + step + tabs.length) % tabs.length]![0];
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="bg-background flex h-full min-h-0 flex-col">
      <div className="border-border flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2 sm:px-4">
        <div
          role="tablist"
          aria-label={C.button}
          className="flex gap-1"
          onKeyDown={onTabKey}
        >
          {tabs.map(([key, label]) => (
            <button
              key={key}
              ref={(el) => {
                tabRefs.current[key] = el;
              }}
              type="button"
              role="tab"
              id={`si-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={`si-panel-${key}`}
              tabIndex={tab === key ? 0 : -1}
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
        <p className="text-muted-foreground min-w-0 basis-full text-xs sm:flex-1 sm:basis-0">
          {C.recordedNote} {C.syntheticNote}
        </p>
        {videoUrl && (
          <a
            href={videoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary text-sm font-medium hover:underline"
          >
            {C.video}
          </a>
        )}
      </div>
      <div
        role="tabpanel"
        id={`si-panel-${tab}`}
        aria-labelledby={`si-tab-${tab}`}
        className="min-h-0 flex-1"
      >
        {tab === "inbox" && (
          <InboxPanel
            emails={replay.emails}
            decisions={decisions}
            onDecide={(id, d) =>
              setDecisions((all) => {
                const next = { ...all };
                if (d) next[id] = d;
                else delete next[id];
                return next;
              })
            }
          />
        )}
        {tab === "ask" && <AskPanel questions={replay.questions} />}
        {tab === "run" && <RunPanel run={replay.run} emails={replay.emails} />}
      </div>
    </div>
  );
}

// --- Inbox -------------------------------------------------------------------------------------------------------------

function InboxPanel({
  emails,
  decisions,
  onDecide,
}: {
  emails: ReplayEmail[];
  decisions: Record<string, DraftDecision>;
  onDecide: (emailId: string, decision: DraftDecision | null) => void;
}) {
  const tour = emails.filter((e) => e.tour);
  const rest = emails.filter((e) => !e.tour);
  const [picked, setPicked] = useState((tour[0] ?? emails[0]!).id);
  // every pick or "Replay" is a new run of the staged reveal; 0 = nothing picked by hand yet
  const [run, setRun] = useState(0);
  const email = emails.find((e) => e.id === picked)!;
  const panel = useRef<HTMLDivElement>(null);
  const detail = useRef<HTMLDivElement>(null);

  // A pick moves the reader to the email: the top of it, and focus, so a keyboard or a phone lands where the eye does.
  // Not on first open (run 0): a phone starts on the list.
  useEffect(() => {
    if (run === 0) return;
    for (const el of [panel.current, detail.current]) if (el) el.scrollTop = 0;
    detail.current?.focus({ preventScroll: true });
  }, [run]);

  const pick = (id: string) => {
    setPicked(id);
    setRun((r) => r + 1);
  };
  const group = (label: string, list: ReplayEmail[]) => (
    <section aria-label={label}>
      <h3 className="text-muted-foreground px-1 pt-1 pb-1.5 text-xs font-medium tracking-wide uppercase">
        {label} · {list.length}
      </h3>
      <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-1">
        {list.map((e) => (
          <li key={e.id}>
            <InboxRow
              email={e}
              current={e.id === picked}
              onPick={() => pick(e.id)}
            />
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div
      ref={panel}
      className="h-full overflow-auto lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:overflow-hidden"
    >
      {/* on a phone the list and the email take turns; from lg they sit side by side */}
      <nav
        aria-label={C.inbox}
        className={`border-border space-y-3 p-3 lg:block lg:overflow-auto lg:border-r ${run > 0 ? "hidden" : ""}`}
      >
        {group(C.tour, tour)}
        {group(C.allMail, rest)}
      </nav>
      <div
        ref={detail}
        tabIndex={-1}
        aria-label={email.subject}
        className={`p-3 outline-none sm:p-4 lg:block lg:overflow-auto ${run > 0 ? "" : "hidden"}`}
      >
        <button
          type="button"
          onClick={() => setRun(0)}
          className="text-primary mb-2 cursor-pointer text-sm font-medium hover:underline lg:hidden"
        >
          ‹ {C.backToInbox}
        </button>
        <EmailRun
          key={`${email.id}:${run}`}
          email={email}
          decision={decisions[email.id] ?? null}
          onDecide={(d) => onDecide(email.id, d)}
          onReplay={() => setRun((r) => r + 1)}
        />
      </div>
    </div>
  );
}

function InboxRow({
  email: e,
  current,
  onPick,
}: {
  email: ReplayEmail;
  current: boolean;
  onPick: () => void;
}) {
  const t = e.triage;
  return (
    <button
      type="button"
      aria-current={current ? "true" : undefined}
      onClick={onPick}
      className={`w-full cursor-pointer rounded-md border px-3 py-2 text-left text-sm ${
        current
          ? "border-primary bg-primary/5"
          : "border-border hover:border-foreground/40"
      }`}
    >
      {e.tour && <span className="block font-semibold">{e.tour.title}</span>}
      <span className="flex items-baseline justify-between gap-2">
        <span className={`truncate ${e.tour ? "text-xs" : "font-medium"}`}>
          {e.fromName}
        </span>
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {day(e.date, false)}
        </span>
      </span>
      <span className="text-muted-foreground block truncate text-xs">
        {e.subject}
      </span>
      <span className="mt-1.5 flex flex-wrap gap-1">
        <Chip value={TYPE_LABEL[t.type] ?? t.type} />
        {t.urgency === "high" && <Chip value="Urgent" tone="warn" />}
        {e.documents.length > 0 && (
          <Chip
            value={
              e.documents.length === 1 ? "PDF" : `${e.documents.length} PDFs`
            }
          />
        )}
        {t.riskFlags.map((r) => (
          <Chip key={r} value={RISK_LABEL[r] ?? r} tone="danger" />
        ))}
      </span>
    </button>
  );
}

// --- one email, stage by stage -----------------------------------------------------------------------------------------

const STEP_MS = 650;

/**
 * An email and its stages, shown one after another. The pause between them is for the eye only: the real time of each
 * call is printed on its stage. A parent restarts it by remounting (`key`).
 */
function EmailRun({
  email,
  decision,
  onDecide,
  onReplay,
}: {
  email: ReplayEmail;
  decision: DraftDecision | null;
  onDecide: (decision: DraftDecision | null) => void;
  onReplay: () => void;
}) {
  const callFor = (stage: ReplayCall["stage"], item: string) =>
    email.calls.find((c) => c.stage === stage && c.item === item);
  const steps: { title: string; body: ReactNode }[] = [
    {
      title: C.stages.triage,
      body: (
        <TriagePanel triage={email.triage} call={callFor("triage", email.id)} />
      ),
    },
    {
      title: C.stages.documents,
      body: email.documents.length ? (
        <div className="space-y-5">
          {email.documents.map((d) => (
            <DocumentPanel
              key={d.id}
              document={d}
              call={callFor("read-docs", d.id)}
            />
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{C.noAttachment}</p>
      ),
    },
    ...(email.case
      ? [{ title: C.stages.case, body: <CasePanel record={email.case} /> }]
      : []),
    ...(email.draft
      ? [
          {
            title: C.stages.draft,
            body: (
              <DraftPanel
                draft={email.draft}
                decision={decision}
                onDecide={onDecide}
              />
            ),
          },
        ]
      : []),
    { title: C.stages.calls, body: <RunDetails calls={email.calls} /> },
  ];

  // how many stages are out
  const [shown, setShown] = useState(0);
  const total = steps.length;
  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const timers = reduced
      ? [setTimeout(() => setShown(total), 0)]
      : Array.from({ length: total }, (_, i) =>
          setTimeout(() => setShown(i + 1), (i + 1) * STEP_MS),
        );
    return () => timers.forEach(clearTimeout);
  }, [total]);

  return (
    <div className="space-y-3">
      <section className="border-border rounded-lg border p-3 sm:p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold">{email.subject}</h3>
            <p className="text-muted-foreground text-xs break-words">
              {C.from} {email.fromName} &lt;{email.fromAddress}&gt; ·{" "}
              {day(email.date)}
              {email.tour && ` · ${email.tour.shows}`}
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
        <pre className="text-foreground/85 bg-muted/50 mt-2 max-h-32 overflow-auto rounded p-2 font-sans text-xs leading-relaxed whitespace-pre-wrap">
          {email.body}
        </pre>
      </section>
      {steps.map((s, i) => (
        <section
          key={s.title}
          aria-live="polite"
          className={`border-border rounded-lg border p-3 sm:p-4 ${i < shown ? "" : "bg-muted/40"}`}
        >
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <span
              className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs ${i < shown ? "bg-foreground text-background" : "bg-border text-muted-foreground"}`}
            >
              {i + 1}
            </span>
            {s.title}
          </h3>
          <div className="mt-2">
            {i < shown ? (
              s.body
            ) : (
              <p className="text-muted-foreground text-sm">{C.waiting}</p>
            )}
          </div>
        </section>
      ))}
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

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  useEffect(() => {
    if (asked.length) end.current?.scrollIntoView({ block: "nearest" });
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
          {questions.some((q) => q.source === "golden") && (
            <GoldenNote>{C.golden.ask}</GoldenNote>
          )}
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

// --- Run: the totals and the pipeline's own checks ---------------------------------------------------------------------

function RunPanel({ run, emails }: { run: ReplayRun; emails: ReplayEmail[] }) {
  const calls = emails.flatMap((e) => e.calls);
  const stages = [...new Set(calls.map((c) => c.stage))].map((stage) => {
    const of = calls.filter((c) => c.stage === stage);
    const ms = of.map((c) => c.ms).sort((a, b) => a - b);
    return {
      stage,
      calls: of.length,
      median: ms[Math.floor((ms.length - 1) / 2)]!,
      slowest: ms[ms.length - 1]!,
      cost: of.reduce((n, c) => n + (c.costUsd ?? 0), 0),
    };
  });
  const totals: [string, string][] = [
    [C.run.calls, count(run.calls)],
    [C.run.time, duration(run.ms)],
    [C.run.tokens, `${count(run.tokensIn)} / ${count(run.tokensOut)}`],
    [C.run.pages, count(run.pages)],
    [C.run.cost, usd(run.costUsd)],
  ];
  const num = "py-1 pr-3 text-right tabular-nums";
  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-3xl space-y-5 p-3 sm:p-4">
        <section>
          <h3 className="font-semibold">{C.run.title}</h3>
          <p className="text-muted-foreground text-xs">
            {day(run.from)} · {C.run.models}: {run.models.join(", ")}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {totals.map(([label, value]) => (
              <div
                key={label}
                className="border-border rounded-md border px-3 py-2"
              >
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd className="text-sm font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground mt-2 text-xs">{run.prices}</p>
        </section>
        <section>
          <h3 className="text-sm font-semibold">{C.run.byStage}</h3>
          <div className="mt-1 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-muted-foreground text-left">
                  <th scope="col" className="py-1 pr-3 font-medium">
                    {C.calls.step}
                  </th>
                  {[C.run.calls, "Median", "Slowest", C.calls.cost].map((h) => (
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
                {stages.map((s) => (
                  <tr key={s.stage} className="border-border border-t">
                    <th scope="row" className="py-1 pr-3 text-left font-medium">
                      {STAGE_LABEL[s.stage] ?? s.stage}
                    </th>
                    <td className={num}>{s.calls}</td>
                    <td className={num}>{duration(s.median)}</td>
                    <td className={num}>{duration(s.slowest)}</td>
                    <td className={num}>{usd(s.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section>
          <h3 className="text-sm font-semibold">{C.run.gates}</h3>
          <ul className="mt-1 space-y-1 text-sm">
            {run.gates.map((g) => (
              <li
                key={g.name}
                className="flex flex-wrap items-baseline justify-between gap-x-3"
              >
                <span>{GATE_LABEL[g.name] ?? g.name}</span>
                <Chip
                  value={
                    g.passed === null
                      ? C.run.notJudged
                      : g.passed
                        ? C.run.passed
                        : C.run.failed
                  }
                  tone={
                    g.passed === null ? "warn" : g.passed ? "plain" : "danger"
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
