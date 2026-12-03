"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { z } from "zod";
import { Badge, type BadgeProps } from "@/components/tremor/badge";
import { Card } from "@/components/tremor/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRoot,
  TableRow,
} from "@/components/tremor/table";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/tremor/tabs";
import { cn } from "@/lib/cn";
import {
  GAP_STATUSES,
  VISITOR_ARTIFACT,
  monthSchema,
  monthsSchema,
  visitorCountsSchema,
  type GapStatus,
  type MonthDoc,
  type OfficeStatus,
  type RevisionFile,
  type VisitorCountsDoc,
  type VisitorVerdict,
} from "@/lib/office-cost/schema";
import {
  NO_FILTER,
  defaultMonth,
  filterLines,
  monthLabel,
  monthTotals,
  type LineFilter,
} from "@/lib/office-cost/shape";
import { visitorSummary } from "@/lib/office-cost/visitor-counts";

/**
 * The Office cost web report (docs/office-cost/README.md): head office's registry of the month-end stock counts,
 * checked against the CRM's book stock. Reads /api/office-cost/* (`months`, then one month per pick) and draws it with
 * the site's Tremor components; every figure comes from lib/office-cost/shape.ts. The month the offices are sending
 * now is live: a count emailed to the demo inbox shows up here after "Reload".
 *
 * A second source beside the database (owner, 12-03): the rows visitors emailed, which the flow writes to a public
 * Google Sheet and never to the database. The route serves them as `visitor-counts`; they have a tab of their own,
 * shown only while that source is switched on (the route answers 404 otherwise).
 */

type Load<T> =
  | { status: "loading" }
  | { status: "error"; message: string; notFound: boolean }
  | { status: "ready"; data: T };

/** A response the route refused, with its HTTP status. */
class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** One artifact of the report's route, parsed with its schema; refetched when `path` or `attempt` changes. */
function useArtifact<T>(
  path: string | null,
  schema: z.ZodType<T>,
  attempt: number,
): Load<T> {
  const key = `${path}#${attempt}`;
  const [settled, setSettled] = useState<{
    key: string;
    load: Load<T>;
  } | null>(null);

  useEffect(() => {
    if (path === null) return;
    const ctrl = new AbortController();
    fetch(`/api/office-cost/${path}`, { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok)
          throw new HttpError(
            res.status === 503
              ? "The report's data is not connected yet."
              : res.status === 429
                ? "Too many requests. Try again in a few minutes."
                : "The data did not load.",
            res.status,
          );
        return res.json();
      })
      .then((json: unknown) => {
        const parsed = schema.safeParse(json);
        if (!parsed.success)
          throw new Error("The data came in an unexpected shape.");
        setSettled({ key, load: { status: "ready", data: parsed.data } });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setSettled({
          key,
          load: {
            status: "error",
            message: e instanceof Error ? e.message : "The data did not load.",
            notFound: e instanceof HttpError && e.status === 404,
          },
        });
      });
    return () => ctrl.abort();
  }, [path, schema, key]);

  return settled?.key === key ? settled.load : { status: "loading" };
}

const usd0 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const usd2 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
/** A shortage, held as a positive size, shown as the negative it is; a zero stays "$0", never "-$0". */
const shortage = (cents: number) => usd0.format(cents === 0 ? 0 : -cents / 100);
const integer = new Intl.NumberFormat("en-US");
const signed = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" });
const percent = new Intl.NumberFormat("en-US", {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const OFFICE_BADGE: Record<
  OfficeStatus,
  { label: string; variant: NonNullable<BadgeProps["variant"]> }
> = {
  sent: { label: "Sent", variant: "success" },
  late: { label: "Late", variant: "warning" },
  rejected: { label: "Rejected", variant: "error" },
  missing: { label: "Missing", variant: "neutral" },
};

const LINE_BADGE: Record<
  GapStatus,
  { label: string; variant: NonNullable<BadgeProps["variant"]> }
> = {
  shortage: { label: "Shortage", variant: "error" },
  surplus: { label: "Surplus", variant: "default" },
  not_in_crm: { label: "Not in CRM", variant: "warning" },
};

const VERDICT_BADGE: Record<
  VisitorVerdict,
  { label: string; variant: NonNullable<BadgeProps["variant"]> }
> = {
  match: { label: "Match", variant: "success" },
  short: { label: "Short", variant: "error" },
  over: { label: "Over", variant: "default" },
  unknown_sku: { label: "Unknown SKU", variant: "warning" },
  not_stocked: { label: "Not stocked", variant: "warning" },
  bad_row: { label: "Bad row", variant: "neutral" },
};

const FILE_BADGE: Record<
  RevisionFile["status"],
  { label: string; variant: NonNullable<BadgeProps["variant"]> }
> = {
  accepted: { label: "Accepted", variant: "success" },
  rejected: { label: "Rejected", variant: "error" },
  superseded: { label: "Replaced", variant: "neutral" },
};

/** "2026-11-03T14:20:05Z" → "2026-11-03 14:20 UTC". Sliced, never parsed: the same text for every viewer. */
const stamp = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;

const CONTROL =
  "border-border text-foreground h-8 rounded-md border bg-white px-2 text-xs";
const PAGE = 100;

function Panel({
  title,
  aside,
  children,
  className,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card asChild className={cn("flex flex-col p-4", className)}>
      <section>
        <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
          <h3 className="text-foreground text-sm font-medium">{title}</h3>
          {aside}
        </div>
        <div className="mt-2 min-w-0">{children}</div>
      </section>
    </Card>
  );
}

function Notice({
  children,
  onRetry,
}: {
  children: ReactNode;
  onRetry?: () => void;
}) {
  return (
    <Card className="flex flex-col items-center gap-3 p-8 text-center">
      <p className="text-muted-foreground text-sm">{children}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className={CONTROL}>
          Try again
        </button>
      )}
    </Card>
  );
}

export function OfficeCostApp() {
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const months = useArtifact("months", monthsSchema, attempt);
  const month =
    picked ??
    (months.status === "ready"
      ? defaultMonth(months.data.months, months.data.open)
      : null);
  const doc = useArtifact(
    month === null ? null : `month/${month}`,
    monthSchema,
    attempt,
  );
  const visitors = useArtifact(VISITOR_ARTIFACT, visitorCountsSchema, attempt);
  const reload = () => setAttempt((a) => a + 1);

  return (
    <div className="bg-background text-foreground min-h-full space-y-3 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="text-base font-semibold">Office cost</h2>
          <p className="text-muted-foreground text-xs">
            Month-end stock counts by office, checked against the CRM book stock
          </p>
        </div>
        {months.status === "ready" && month !== null && (
          <div className="flex items-center gap-2">
            {month === months.data.open && (
              <Badge variant="warning">Open month</Badge>
            )}
            <label className="text-muted-foreground flex items-center gap-2 text-xs">
              Month
              <select
                value={month}
                onChange={(e) => setPicked(e.target.value)}
                className={CONTROL}
              >
                {months.data.months.toReversed().map((m) => (
                  <option key={m} value={m}>
                    {monthLabel(m)}
                    {m === months.data.open ? " (open)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" onClick={reload} className={CONTROL}>
              Reload
            </button>
          </div>
        )}
      </header>

      {months.status === "error" ? (
        <Notice onRetry={reload}>{months.message}</Notice>
      ) : doc.status === "error" ? (
        <Notice onRetry={reload}>{doc.message}</Notice>
      ) : doc.status === "loading" ? (
        <Notice>Loading the month…</Notice>
      ) : (
        // keyed by month: the filters and the page size start over with each month
        <Month key={doc.data.month} doc={doc.data} visitors={visitors} />
      )}
    </div>
  );
}

function Month({
  doc,
  visitors,
}: {
  doc: MonthDoc;
  visitors: Load<VisitorCountsDoc>;
}) {
  // no tab while the answer is on its way (it would vanish again where the source is off) or the source is off
  const visitorTab =
    visitors.status === "ready" ||
    (visitors.status === "error" && !visitors.notFound);
  const [filter, setFilter] = useState<LineFilter>(NO_FILTER);
  const [shown, setShown] = useState(PAGE);
  const totals = useMemo(() => monthTotals(doc), [doc]);
  const lines = useMemo(
    () => filterLines(doc.lines, filter),
    [doc.lines, filter],
  );
  const officeName = useMemo(
    () => new Map(doc.offices.map((o) => [o.id, o.name])),
    [doc.offices],
  );
  const set = (patch: Partial<LineFilter>) => {
    setFilter((f) => ({ ...f, ...patch }));
    setShown(PAGE);
  };
  const inCount = totals.offices.sent + totals.offices.late;
  const maxShortage = Math.max(
    1,
    ...doc.categories.map((c) => c.shortageCents),
  );
  const label = monthLabel(doc.month);

  const tiles: { label: string; value: string; note: string; tone?: string }[] =
    [
      {
        label: "Offices in",
        value: `${inCount} of ${doc.offices.length}`,
        note: `${totals.offices.late} late · ${totals.offices.rejected} rejected · ${totals.offices.missing} missing`,
      },
      {
        label: "Shortage",
        value: shortage(totals.shortageCents),
        note: "counted below the book",
        tone: "text-red-700",
      },
      {
        label: "Surplus",
        value: usd0.format(totals.surplusCents / 100),
        note: "counted above the book",
      },
      {
        label: "Net gap",
        value: usd0.format(totals.netCents / 100),
        note: `${integer.format(totals.damagedQty)} damaged units, ${usd0.format(totals.damagedCents / 100)}`,
        tone: totals.netCents < 0 ? "text-red-700" : undefined,
      },
      {
        label: "Lines matching the book",
        value:
          totals.matchRate === null ? "—" : percent.format(totals.matchRate),
        note: `${integer.format(totals.counted)} counted · ${integer.format(totals.notCounted)} not counted`,
      },
    ];

  return (
    <>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <Card key={t.label} className="p-3">
            <dt className="text-muted-foreground text-xs font-medium">
              {t.label}
            </dt>
            <dd
              className={cn(
                "mt-1 text-2xl font-semibold tracking-tight",
                t.tone,
              )}
            >
              {t.value}
            </dd>
            <dd className="text-muted-foreground mt-0.5 text-xs">{t.note}</dd>
          </Card>
        ))}
      </dl>

      {inCount === 0 && (
        <Notice>
          No office has an accepted count for {label} yet
          {doc.open
            ? ". Email a filled count sheet to the demo inbox, then press Reload."
            : "."}
        </Notice>
      )}

      <div className="grid gap-3 lg:grid-cols-3">
        <Panel
          title="Offices"
          className="lg:col-span-2"
          aside={
            filter.office !== "all" && (
              <button
                type="button"
                onClick={() => set({ office: "all" })}
                className="text-primary text-xs hover:underline"
              >
                Show all offices
              </button>
            )
          }
        >
          <TableRoot>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Office</TableHeaderCell>
                  <TableHeaderCell>Status</TableHeaderCell>
                  <TableHeaderCell>Last received</TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Lines
                  </TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Shortage
                  </TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Surplus
                  </TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {doc.offices.map((o) => {
                  const on = filter.office === o.id;
                  const counted =
                    o.lines.match +
                    o.lines.shortage +
                    o.lines.surplus +
                    o.lines.notInCrm;
                  return (
                    <TableRow key={o.id} className={on ? "bg-muted" : ""}>
                      <TableCell className="py-1.5">
                        <button
                          type="button"
                          aria-pressed={on}
                          title={`Show only ${o.name} in the discrepancies`}
                          onClick={() => set({ office: on ? "all" : o.id })}
                          className="text-foreground text-left font-medium hover:underline"
                        >
                          {o.id} · {o.name}
                        </button>
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Badge variant={OFFICE_BADGE[o.status].variant}>
                          {OFFICE_BADGE[o.status].label}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-1.5 tabular-nums">
                        {o.lastReceivedAt ? stamp(o.lastReceivedAt) : "—"}
                      </TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">
                        {integer.format(counted)}
                      </TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">
                        {shortage(o.shortageCents)}
                      </TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">
                        {usd0.format((o.surplusCents + o.notInCrmCents) / 100)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableRoot>
        </Panel>

        <Panel title="Shortage by category">
          {doc.categories.length === 0 ? (
            <p className="text-muted-foreground text-sm">No gaps.</p>
          ) : (
            <ul className="space-y-1.5">
              {doc.categories.map((c) => {
                const on = filter.category === c.category;
                return (
                  <li key={c.category}>
                    <button
                      type="button"
                      aria-pressed={on}
                      title={`Show only ${c.category} in the discrepancies`}
                      onClick={() => set({ category: on ? "all" : c.category })}
                      className={cn(
                        "block w-full rounded-sm text-left text-xs",
                        on && "bg-muted",
                      )}
                    >
                      <span className="flex justify-between gap-2">
                        <span className="truncate">{c.category}</span>
                        <span className="tabular-nums">
                          {shortage(c.shortageCents)}
                        </span>
                      </span>
                      <span className="bg-muted mt-0.5 block h-1.5 rounded-full">
                        <span
                          className="block h-full rounded-full bg-red-600"
                          style={{
                            width: `${(c.shortageCents / maxShortage) * 100}%`,
                          }}
                        />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      <Card className="p-4">
        <Tabs defaultValue="lines">
          <TabsList>
            <TabsTrigger value="lines">
              Discrepancies ({integer.format(doc.linesTotal)})
            </TabsTrigger>
            <TabsTrigger value="files">
              Files ({integer.format(doc.files.length)})
            </TabsTrigger>
            {visitorTab && (
              <TabsTrigger value="visitors">
                Visitor counts
                {visitors.status === "ready"
                  ? ` (${integer.format(visitors.data.rows.length)})`
                  : ""}
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="lines" className="mt-3 space-y-2">
            <div
              role="group"
              aria-label="Filter the discrepancies"
              className="flex flex-wrap items-center gap-2"
            >
              <select
                aria-label="Office"
                value={filter.office}
                onChange={(e) => set({ office: e.target.value })}
                className={CONTROL}
              >
                <option value="all">All offices</option>
                {doc.offices.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.id} · {o.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Status"
                value={filter.status}
                onChange={(e) =>
                  set({
                    status:
                      GAP_STATUSES.find((s) => s === e.target.value) ?? "all",
                  })
                }
                className={CONTROL}
              >
                <option value="all">All statuses</option>
                {GAP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {LINE_BADGE[s].label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Category"
                value={filter.category}
                onChange={(e) => set({ category: e.target.value })}
                className={CONTROL}
              >
                <option value="all">All categories</option>
                {doc.categories.map((c) => (
                  <option key={c.category} value={c.category}>
                    {c.category}
                  </option>
                ))}
              </select>
              <input
                type="search"
                aria-label="SKU or product"
                placeholder="SKU or product"
                value={filter.query}
                onChange={(e) => set({ query: e.target.value })}
                className={cn(CONTROL, "w-44")}
              />
              <span className="text-muted-foreground text-xs">
                {integer.format(lines.length)} lines, largest value first
                {doc.lines.length < doc.linesTotal
                  ? ` (the top ${integer.format(doc.lines.length)} of ${integer.format(doc.linesTotal)} are loaded)`
                  : ""}
              </span>
            </div>
            <TableRoot>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Office</TableHeaderCell>
                    <TableHeaderCell>SKU</TableHeaderCell>
                    <TableHeaderCell>Product</TableHeaderCell>
                    <TableHeaderCell>Category</TableHeaderCell>
                    <TableHeaderCell className="text-right">
                      Book
                    </TableHeaderCell>
                    <TableHeaderCell className="text-right">
                      Counted
                    </TableHeaderCell>
                    <TableHeaderCell className="text-right">
                      Damaged
                    </TableHeaderCell>
                    <TableHeaderCell className="text-right">
                      Diff
                    </TableHeaderCell>
                    <TableHeaderCell className="text-right">
                      Value
                    </TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {lines.slice(0, shown).map((l) => (
                    <TableRow key={`${l.officeId}/${l.sku}`}>
                      <TableCell
                        className="py-1.5"
                        title={officeName.get(l.officeId)}
                      >
                        {l.officeId}
                      </TableCell>
                      <TableCell className="py-1.5 tabular-nums">
                        {l.sku}
                      </TableCell>
                      <TableCell className="py-1.5">{l.product}</TableCell>
                      <TableCell className="py-1.5">{l.category}</TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">
                        {integer.format(l.bookQty)}
                      </TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">
                        {integer.format(l.countedQty)}
                      </TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">
                        {integer.format(l.damagedQty)}
                      </TableCell>
                      <TableCell className="py-1.5 text-right tabular-nums">
                        {signed.format(l.diffQty)} {l.unit}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "py-1.5 text-right tabular-nums",
                          l.diffCents < 0 && "text-red-700",
                        )}
                      >
                        {usd2.format(l.diffCents / 100)}
                      </TableCell>
                      <TableCell className="py-1.5">
                        <Badge variant={LINE_BADGE[l.status].variant}>
                          {LINE_BADGE[l.status].label}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableRoot>
            {lines.length === 0 && (
              <p className="text-muted-foreground py-4 text-center text-sm">
                No lines differ from the book here.
              </p>
            )}
            {lines.length > shown && (
              <button
                type="button"
                onClick={() => setShown((n) => n + PAGE)}
                className={CONTROL}
              >
                Show {Math.min(PAGE, lines.length - shown)} more
              </button>
            )}
          </TabsContent>

          <TabsContent value="files" className="mt-3">
            {doc.files.length === 0 ? (
              <p className="text-muted-foreground py-4 text-center text-sm">
                No files for {label} yet.
              </p>
            ) : (
              <TableRoot>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Received</TableHeaderCell>
                      <TableHeaderCell>Office</TableHeaderCell>
                      <TableHeaderCell>File</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell className="text-right">
                        Rows
                      </TableHeaderCell>
                      <TableHeaderCell>Problems found</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {doc.files.toReversed().map((f) => (
                      <TableRow key={f.id}>
                        <TableCell className="py-1.5 align-top tabular-nums">
                          {stamp(f.receivedAt)}
                        </TableCell>
                        <TableCell className="py-1.5 align-top">
                          {f.officeId ?? "—"}
                        </TableCell>
                        <TableCell className="py-1.5 align-top">
                          {f.fileName}
                        </TableCell>
                        <TableCell className="py-1.5 align-top">
                          <Badge variant={FILE_BADGE[f.status].variant}>
                            {FILE_BADGE[f.status].label}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-1.5 text-right align-top tabular-nums">
                          {integer.format(f.rowCount)}
                        </TableCell>
                        <TableCell className="py-1.5 align-top whitespace-normal">
                          {f.errors.length === 0 ? (
                            "—"
                          ) : (
                            <ul className="space-y-0.5">
                              {f.errors.map((e, i) => (
                                <li key={i}>
                                  {(e.sheet || e.cell) && (
                                    <b className="font-medium">
                                      {[e.sheet, e.cell]
                                        .filter(Boolean)
                                        .join(" ")}
                                      :{" "}
                                    </b>
                                  )}
                                  {e.problem}
                                </li>
                              ))}
                            </ul>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableRoot>
            )}
          </TabsContent>

          {visitorTab && (
            <TabsContent value="visitors" className="mt-3 space-y-3">
              {visitors.status === "ready" ? (
                <VisitorCounts doc={visitors.data} />
              ) : (
                <p className="text-muted-foreground py-4 text-center text-sm">
                  The visitor rows did not load. Press Reload to try again.
                </p>
              )}
            </TabsContent>
          )}
        </Tabs>
      </Card>
    </>
  );
}

/** Whole dollars unless there are cents to show. */
const money = (cents: number) =>
  (cents % 100 === 0 ? usd0 : usd2).format(cents / 100);
const quantity = (n: number | null) => (n === null ? "—" : integer.format(n));
/** "2026-12-03T14:20:05Z" → "12-03 14:20": the rows are a day old at most, and the column says UTC. */
const shortStamp = (iso: string) => `${iso.slice(5, 10)} ${iso.slice(11, 16)}`;

function VisitorCounts({ doc }: { doc: VisitorCountsDoc }) {
  const [shown, setShown] = useState(PAGE);
  const summary = useMemo(() => visitorSummary(doc.rows), [doc.rows]);
  const stats = [
    { label: "Rows", value: integer.format(summary.rows) },
    { label: "Short", value: integer.format(summary.short) },
    { label: "Over", value: integer.format(summary.over) },
    {
      label: "Diff cost",
      value: money(summary.diffCents),
      tone: summary.diffCents < 0 ? "text-red-700" : undefined,
    },
  ];

  return (
    <>
      <p className="text-muted-foreground text-xs">
        Rows visitors sent in the last 24 hours, checked by n8n against CRM book
        stock. They live in a public Google Sheet, not in the database.
      </p>
      {!doc.ok ? (
        <p className="text-muted-foreground py-4 text-center text-sm">
          The visitor sheet did not answer. Press Reload in a minute.
        </p>
      ) : doc.rows.length === 0 ? (
        <p className="text-muted-foreground py-4 text-center text-sm">
          No visitor rows in the last 24 hours. Try it yourself: email a few
          count rows to the demo inbox (the steps are on the page behind this
          report), then press Reload.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-start gap-x-8 gap-y-3">
            <dl className="flex gap-6">
              {stats.map((stat) => (
                <div key={stat.label}>
                  <dt className="text-muted-foreground text-xs font-medium">
                    {stat.label}
                  </dt>
                  <dd
                    className={cn(
                      "text-lg font-semibold tracking-tight tabular-nums",
                      stat.tone,
                    )}
                  >
                    {stat.value}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="min-w-0">
              <p className="text-muted-foreground text-xs font-medium">
                Diff cost by office
              </p>
              <ul className="mt-1 flex flex-wrap gap-1.5">
                {summary.offices.map((o) => (
                  <li
                    key={o.officeCode}
                    title={`${o.rows} rows · ${o.short} short · ${o.over} over`}
                    className="border-border rounded-md border px-2 py-0.5 text-xs tabular-nums"
                  >
                    <span className="font-medium">{o.officeCode}</span>{" "}
                    <span className={o.diffCents < 0 ? "text-red-700" : ""}>
                      {money(o.diffCents)}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      · {integer.format(o.rows)} {o.rows === 1 ? "row" : "rows"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <TableRoot>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Time, UTC</TableHeaderCell>
                  <TableHeaderCell>Office</TableHeaderCell>
                  <TableHeaderCell>Month</TableHeaderCell>
                  <TableHeaderCell>SKU</TableHeaderCell>
                  <TableHeaderCell>Product</TableHeaderCell>
                  <TableHeaderCell className="text-right">Book</TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Counted
                  </TableHeaderCell>
                  <TableHeaderCell className="text-right">
                    Damaged
                  </TableHeaderCell>
                  <TableHeaderCell className="text-right">Diff</TableHeaderCell>
                  <TableHeaderCell>Verdict</TableHeaderCell>
                  <TableHeaderCell>Comment</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {doc.rows.slice(0, shown).map((r, i) => (
                  // the browser gets no row id; the list is replaced whole on Reload and only grows at its end
                  <TableRow key={i}>
                    <TableCell
                      className="py-1.5 align-top tabular-nums"
                      title={stamp(r.receivedAt)}
                    >
                      {shortStamp(r.receivedAt)}
                    </TableCell>
                    <TableCell className="py-1.5 align-top">
                      {r.officeCode}
                    </TableCell>
                    <TableCell className="py-1.5 align-top">
                      {monthLabel(r.month)}
                    </TableCell>
                    <TableCell className="py-1.5 align-top tabular-nums">
                      {r.sku}
                    </TableCell>
                    <TableCell className="max-w-56 min-w-36 py-1.5 align-top [overflow-wrap:anywhere] whitespace-normal">
                      {r.product || "—"}
                    </TableCell>
                    <TableCell className="py-1.5 text-right align-top tabular-nums">
                      {quantity(r.bookQty)}
                    </TableCell>
                    <TableCell className="py-1.5 text-right align-top tabular-nums">
                      {quantity(r.countedQty)}
                    </TableCell>
                    <TableCell className="py-1.5 text-right align-top tabular-nums">
                      {quantity(r.damagedQty)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "py-1.5 text-right align-top tabular-nums",
                        (r.diffQty ?? 0) < 0 && "text-red-700",
                      )}
                      title={
                        r.diffCents === null ? undefined : money(r.diffCents)
                      }
                    >
                      {r.diffQty === null ? "—" : signed.format(r.diffQty)}
                    </TableCell>
                    <TableCell className="py-1.5 align-top">
                      <Badge variant={VERDICT_BADGE[r.verdict].variant}>
                        {VERDICT_BADGE[r.verdict].label}
                      </Badge>
                    </TableCell>
                    <TableCell className="max-w-64 min-w-40 py-1.5 align-top [overflow-wrap:anywhere] whitespace-normal">
                      {r.comment || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableRoot>
          {doc.rows.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className={CONTROL}
            >
              Show {Math.min(PAGE, doc.rows.length - shown)} more
            </button>
          )}
          {doc.truncated && (
            <p className="text-muted-foreground text-xs">
              The sheet holds more rows than the report reads; these are the
              newest.
            </p>
          )}
        </>
      )}
    </>
  );
}
