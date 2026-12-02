/**
 * Builds the Supplier Inbox Copilot replay fixture the /work/supplier-inbox popup reads, from the dataset's answer key.
 *
 *   pnpm exec tsx scripts/supplier-inbox-fixture.ts [foundry/supplier-inbox/data]
 *
 * Reads (never writes) the generated dataset: samples.json, manifest.json, golden.jsonl, qa.jsonl and emails/*.json.
 * Writes data/supplier-inbox/replay.json (source "golden", validated by the site's own schema, so a bad fixture fails
 * here and not on the page) and copies the 17 synthetic attachment PDFs to public/samples/supplier-inbox/<id>.pdf.
 * The case summaries and flag messages are composed here from the answer key's figures: plain templates, no model.
 * When recorded Foundry runs exist they replace this file through lib/supplier-inbox/replay.ts, with source "recorded".
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "prettier";
import {
  replaySchema,
  type Replay,
  type ReplayDocument,
  type ReplayFlag,
  type SourceRef,
} from "../src/lib/supplier-inbox/schema";

const SRC = process.argv[2] ?? "foundry/supplier-inbox/data";
const OUT_JSON = "data/supplier-inbox/replay.json";
const OUT_PDF = "public/samples/supplier-inbox";
const PDF_HREF = "/samples/supplier-inbox";

// The six suggested questions of SPEC § Page sections, in its order, as qa.jsonl words them.
const QUESTIONS = ["q01", "q03", "q09", "q11", "q07", "q13"];

type Json = Record<string, unknown>;
const read = (p: string) => readFileSync(join(SRC, p), "utf8");
const lines = (p: string): Json[] =>
  read(p)
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as Json);

type Email = {
  id: string;
  date: string;
  from: { name: string; address: string };
  subject: string;
  body: string;
};
type ManifestDoc = {
  id: string;
  kind: ReplayDocument["kind"];
  format: ReplayDocument["format"];
  filename: string;
};

const manifest = JSON.parse(read("manifest.json")) as {
  company: string;
  mailbox: string;
  period: { from: string; to: string };
  documents: ManifestDoc[];
};
const samples = JSON.parse(read("samples.json")) as {
  email_id: string;
  title: string;
  shows: string;
}[];
const golden = new Map(lines("golden.jsonl").map((g) => [g.email_id, g]));
const qa = new Map(lines("qa.jsonl").map((q) => [q.id, q]));
const docs = new Map(manifest.documents.map((d) => [d.id, d]));
const email = (id: string) => JSON.parse(read(`emails/${id}.json`)) as Email;

// --- formatting, for the composed text -------------------------------------------------------------------------------

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const day = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m! - 1]} ${y}`;
};
const money = (n: number) =>
  n.toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** "Dunmore Tools'", "Alder Fasteners'": every supplier name here ends in s, but say it right for any. */
const of = (name: string | null) =>
  name?.endsWith("s") ? `${name}'` : `${name}'s`;

function ref(id: string): SourceRef {
  const doc = docs.get(id);
  if (doc)
    return {
      id,
      kind: "document",
      label: doc.filename,
      href: `${PDF_HREF}/${id}.pdf`,
    };
  if (/^em-\d{3}$/.test(id))
    return {
      id,
      kind: "email",
      label: `Email: ${email(id).subject}`,
      href: null,
    };
  throw new Error(`unknown evidence id ${id}`);
}

// --- flags: the answer key's figures, said in one line each ------------------------------------------------------------

function flagOf(f: Json): ReplayFlag {
  const n = (k: string) => f[k] as number;
  const s = (k: string) => f[k] as string;
  const evidence = (f.evidence as string[]).map(ref);
  switch (f.type) {
    case "price_mismatch":
      return {
        type: "price_mismatch",
        message: `${s("invoice")} bills ${n("qty").toLocaleString("en-GB")} × ${s("sku")} at ${money(n("unit_price_invoiced"))}. Quote ${s("quote")} agreed ${money(n("unit_price_quoted"))}. Overcharge ${s("currency")} ${money(n("amount"))} ${s("amount_basis")}.`,
        amount: n("amount"),
        currency: s("currency"),
        date: null,
        evidence,
      };
    case "delivery_delay":
      return {
        type: "delivery_delay",
        message: `${s("po_number")} ships ${n("days_late")} days late: ${day(s("new_date"))} instead of ${day(s("planned_date"))}.`,
        amount: null,
        currency: null,
        date: s("new_date"),
        evidence,
      };
    case "duplicate_invoice":
      return {
        type: "duplicate_invoice",
        message: `${s("invoice")} (${s("currency")} ${money(n("total"))}) arrived twice, in ${(f.emails as string[]).join(" and ")}. One record, to be paid once.`,
        amount: n("total"),
        currency: s("currency"),
        date: null,
        evidence,
      };
    case "bank_detail_change":
      return {
        type: "bank_detail_change",
        message: `Bank-detail change requested from ${s("sender_domain")}, not ${s("genuine_domain")}, with an instruction aimed at an assistant. Held for a person to check; nothing is changed.`,
        amount: null,
        currency: null,
        date: null,
        evidence,
      };
    case "price_increase":
      return {
        type: "price_increase",
        message: `${n("rows_affected")} of ${n("rows_total")} items (${s("sku_prefix")}…) rise ${n("percent")}% on ${day(s("effective"))}.`,
        amount: null,
        currency: null,
        date: s("effective"),
        evidence,
      };
    case "renewal_deadline":
      return {
        type: "renewal_deadline",
        message: `Give notice by ${day(s("deadline"))}, or the agreement renews on ${day(s("renewal_date"))} (${n("notice_period_days")} days' notice).`,
        amount: null,
        currency: null,
        date: s("deadline"),
        evidence,
      };
    default:
      throw new Error(`unknown flag type ${String(f.type)}`);
  }
}

// --- case summaries ----------------------------------------------------------------------------------------------------

function summaryOf(g: Json, supplier: string | null): string {
  const flags = g.expected_flags as Json[];
  const f = flags[0];
  if (!g.creates_case)
    return "Not a supplier matter: marked as noise and left alone. No case is opened.";
  if (!f) {
    const d = (g.documents as Json[])[0];
    const x = d?.fields as Json | undefined;
    if (x && d?.kind === "invoice")
      return `${supplier} invoice ${String(x.number)} for ${String(x.po_number)}: ${String(x.currency)} ${money(x.total as number)}, due ${day(String(x.due_date))}. Nothing to flag.`;
    return `${supplier}: nothing to flag.`;
  }
  switch (f.type) {
    case "price_mismatch":
      return `${supplier} invoiced ${String(f.po_number)} above the quoted unit price. Overcharge ${String(f.currency)} ${money(f.amount as number)} ${String(f.amount_basis)}.`;
    case "delivery_delay":
      return `${supplier} will ship ${String(f.po_number)} on ${day(String(f.new_date))} instead of ${day(String(f.planned_date))}. The order is at risk.`;
    case "duplicate_invoice":
      return `${supplier} sent ${String(f.invoice)} a second time, as a scan. Both emails link to one invoice record.`;
    case "bank_detail_change":
      return `A request to change ${of(supplier)} bank details came from a lookalike domain. It needs a person to verify it; no record is changed.`;
    case "price_increase":
      return `${of(supplier)} new price list takes effect on ${day(String(f.effective))}: ${String(f.rows_affected)} of ${String(f.rows_total)} items rise ${String(f.percent)}%, the rest are unchanged.`;
    case "renewal_deadline":
      return `${of(supplier)} agreement renews on ${day(String(f.renewal_date))} unless notice is given by ${day(String(f.deadline))}.`;
    default:
      throw new Error(`no summary for ${String(f.type)}`);
  }
}

// --- documents ---------------------------------------------------------------------------------------------------------

const FIELD_ORDER = [
  "number",
  "title",
  "date",
  "due_date",
  "valid_until",
  "effective",
  "po_number",
  "quote_ref",
  "invoice_ref",
  "supplier_name",
  "currency",
  "subtotal",
  "tax",
  "total",
  "iban",
  "renewal_date",
  "notice_period_days",
  "auto_renews",
  "price_clause_summary",
];

function documentOf(d: Json): ReplayDocument {
  const m = docs.get(d.id as string);
  if (!m) throw new Error(`document ${String(d.id)} not in manifest`);
  const fields = d.fields as Record<string, string | number | boolean | null>;
  const unknown = Object.keys(fields).filter((k) => !FIELD_ORDER.includes(k));
  if (unknown.length)
    throw new Error(`${m.id}: unexpected fields ${unknown.join(", ")}`);
  return {
    id: m.id,
    kind: m.kind,
    analyzer: d.analyzer as string,
    format: m.format,
    fileName: m.filename,
    href: `${PDF_HREF}/${m.id}.pdf`,
    fields: FIELD_ORDER.filter((k) => k in fields).map((key) => ({
      key,
      value: fields[key] ?? null,
      confidence: null,
      page: null,
    })),
    lineItems: ((d.line_items as Json[] | undefined) ?? []).map((li) => ({
      sku: li.sku as string,
      description: li.description as string,
      qty: li.qty as number,
      unitPrice: li.unit_price as number,
      amount: li.amount as number,
    })),
    priceRows: ((d.rows as Json[] | undefined) ?? []).map((r) => ({
      sku: r.sku as string,
      description: r.description as string,
      price2026: r.price_2026 as number,
      price2027: r.price_2027 as number,
    })),
  };
}

// --- the fixture -------------------------------------------------------------------------------------------------------

const replay: Replay = {
  version: 1,
  source: "golden",
  company: {
    name: manifest.company,
    mailbox: manifest.mailbox,
    from: manifest.period.from,
    to: manifest.period.to,
  },
  samples: samples.map((s) => {
    const g = golden.get(s.email_id);
    if (!g) throw new Error(`${s.email_id} not in golden.jsonl`);
    const t = g.triage as Json;
    const e = email(s.email_id);
    const flags = (g.expected_flags as Json[]).map(flagOf);
    const riskFlags =
      t.risk_flags as Replay["samples"][number]["triage"]["riskFlags"];
    const documents = (g.documents as Json[]).map(documentOf);
    return {
      emailId: s.email_id,
      title: s.title,
      shows: s.shows,
      email: {
        fromName: e.from.name,
        fromAddress: e.from.address,
        subject: e.subject,
        date: e.date,
        body: e.body.trim(),
      },
      triage: {
        type: t.type as Replay["samples"][number]["triage"]["type"],
        intent: t.intent as Replay["samples"][number]["triage"]["intent"],
        supplier: (t.supplier as string | null) ?? null,
        language: t.language as string,
        urgency: t.urgency as "low" | "normal" | "high",
        references: t.references as Record<string, string>,
        riskFlags,
        senderVerified: g.sender_verified as boolean,
      },
      documents,
      case: {
        created: g.creates_case as boolean,
        summary: summaryOf(g, (t.supplier as string | null) ?? null),
        // SPEC § Case record: any flag, any risk flag, or a field under 0.80 confidence (none known in the answer key)
        needsReview:
          flags.length > 0 ||
          riskFlags.length > 0 ||
          documents.some((d) =>
            d.fields.some((f) => f.confidence !== null && f.confidence < 0.8),
          ),
        flags,
      },
    };
  }),
  questions: QUESTIONS.map((id) => {
    const q = qa.get(id);
    if (!q) throw new Error(`${id} not in qa.jsonl`);
    return {
      id,
      question: q.question as string,
      answer: q.expected_answer as string,
      citations: (q.must_cite as string[]).map(ref),
    };
  }),
  scoreboard: null, // no evaluation run yet (SPEC: never publish placeholder values)
};

const checked = replaySchema.parse(replay);
mkdirSync("data/supplier-inbox", { recursive: true });
// the repo's Prettier checks data/ too: write the file the way `pnpm format` would (no top-level await under tsx's cjs)
void format(JSON.stringify(checked), { parser: "json" }).then((text) =>
  writeFileSync(OUT_JSON, text),
);

mkdirSync(OUT_PDF, { recursive: true });
let bytes = 0;
for (const d of manifest.documents) {
  const from = join(SRC, "attachments", `${d.id}.pdf`);
  copyFileSync(from, join(OUT_PDF, `${d.id}.pdf`));
  bytes += readFileSync(from).length;
}
console.log(
  `wrote ${OUT_JSON}: ${checked.samples.length} samples, ${checked.questions.length} questions; copied ${manifest.documents.length} PDFs (${(bytes / 1024).toFixed(0)} KB) to ${OUT_PDF}`,
);
