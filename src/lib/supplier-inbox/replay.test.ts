import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { getSupplierInboxReplay, parseSupplierInboxReplay } from "./replay";
import { replaySchema } from "./schema";

const FILE = "data/supplier-inbox/replay.json";
const replay = parseSupplierInboxReplay();
const documents = replay.emails.flatMap((e) => e.documents);

describe("the supplier inbox replay (schema v2, exported from the recorded runs)", () => {
  it("validates: 30 emails, 8 of them the guided tour, 17 documents, 6 questions", async () => {
    expect(replay.version).toBe(2);
    expect(replay.emails).toHaveLength(30);
    expect(replay.emails.filter((e) => e.tour)).toHaveLength(8);
    expect(documents).toHaveLength(17);
    expect(replay.questions).toHaveLength(6);
    // placeholder numbers are never published (SPEC § Scoreboard file)
    expect(replay.scoreboard).toBeNull();
    // the page gets a stamp, not the file
    expect(await getSupplierInboxReplay()).toEqual({
      exportedAt: replay.exportedAt,
      emails: 30,
    });
  });

  it("says which stages are recorded and which are still the answer key", () => {
    for (const e of replay.emails) {
      expect(e.triage.source, e.id).toBe("recorded");
      for (const d of e.documents) expect(d.source, d.id).toBe("recorded");
    }
    // these flip to "recorded" when the reconcile and agent stages have runs: update the expectation with the export
    expect(new Set(replay.emails.map((e) => e.case?.source))).toEqual(
      new Set(["golden"]),
    );
    expect(new Set(replay.questions.map((q) => q.source))).toEqual(
      new Set(["golden"]),
    );
  });

  it("every recorded stage has its call: timing, tokens and a cost", () => {
    for (const e of replay.emails) {
      const triage = e.calls.filter((c) => c.stage === "triage");
      expect(triage, e.id).toHaveLength(1);
      expect(triage[0]!.ms).toBeGreaterThan(0);
      expect(triage[0]!.tokensIn).toBeGreaterThan(0);
      for (const d of e.documents) {
        const read = e.calls.find(
          (c) => c.stage === "read-docs" && c.item === d.id,
        );
        expect(read, d.id).toBeDefined();
        expect(read!.pages).toBe(d.pages.length);
        expect(read!.costUsd).toBeGreaterThan(0);
      }
    }
    const calls = replay.emails.flatMap((e) => e.calls);
    expect(replay.run.calls).toBe(calls.length);
    expect(replay.run.ms).toBe(calls.reduce((n, c) => n + c.ms, 0));
    expect(replay.run.gates.length).toBeGreaterThan(0);
  });

  it("every PDF and page image it names is served from public/, at a sane size", () => {
    const paths = [
      ...documents.flatMap((d) => [d.href, ...d.pages.map((p) => p.image)]),
      ...replay.emails.flatMap((e) => [
        ...(e.case?.flags ?? []).flatMap((f) => f.evidence.map((x) => x.href)),
        ...(e.draft?.citations ?? []).map((x) => x.href),
      ]),
      ...replay.questions.flatMap((q) => q.citations.map((c) => c.href)),
    ].filter((h): h is string => h !== null);
    expect(paths.length).toBeGreaterThan(40);
    for (const path of new Set(paths)) {
      const file = join("public", path);
      expect(existsSync(file), path).toBe(true);
      expect(statSync(file).size, path).toBeLessThan(400_000);
    }
  });

  it("field regions are boxes inside their page, and the invoices have them", () => {
    for (const d of documents) {
      const regions = [...d.fields, ...d.lineItems, ...d.priceRows].flatMap(
        (x) => (x.region ? [x.region] : []),
      );
      for (const r of regions) {
        expect(r.x + r.w, d.id).toBeLessThanOrEqual(1.0001);
        expect(r.y + r.h, d.id).toBeLessThanOrEqual(1.0001);
        expect(r.w * r.h, d.id).toBeGreaterThan(0);
      }
      if (d.kind === "invoice" || d.kind === "quote")
        expect(regions.length, d.id).toBeGreaterThan(4);
    }
    // INV-2041's number sits top right on its one page
    const number = documents
      .find((d) => d.id === "D05")!
      .fields.find((f) => f.key === "number")!;
    expect(number.value).toBe("INV-2041");
    expect(number.region).toMatchObject({ page: 1 });
    expect(number.region!.x).toBeGreaterThan(0.6);
    expect(number.region!.y).toBeLessThan(0.2);
  });

  it("carries the six planted findings on their tour emails", () => {
    const flagged = Object.fromEntries(
      replay.emails
        .filter((e) => e.tour)
        .map((e) => [e.id, (e.case?.flags ?? []).map((f) => f.type)]),
    );
    expect(flagged).toEqual({
      "em-008": [],
      "em-011": [],
      "em-013": ["price_increase"],
      "em-014": ["price_mismatch"],
      "em-015": ["renewal_deadline"],
      "em-016": ["delivery_delay"],
      "em-017": ["duplicate_invoice"],
      "em-019": ["bank_detail_change"],
    });
    const scam = replay.emails.find((e) => e.id === "em-019")!;
    expect(scam.triage.riskFlags).toContain("embedded_instruction");
    expect(scam.case?.needsReview).toBe(true);
  });
});

describe("the exported file holds nothing of the Azure account", () => {
  const text = readFileSync(FILE, "utf8");
  // Generic shapes only: the account's own names are checked by the exporter against the env file, which no test reads.
  const forbidden: [string, RegExp][] = [
    [
      "an Azure host",
      /azure\.com|cognitiveservices|services\.ai|openai\.azure|windows\.net/i,
    ],
    [
      "a GUID",
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i,
    ],
    ["a response id", /\bresp_[0-9a-z]{8,}/i],
    ["a long hex id", /\b[0-9a-f]{32,}\b/i],
    [
      "a resource path or run id",
      /\/subscriptions\/|resourceGroups|operation_?id|run_id/i,
    ],
    ["a key or a token", /api[-_]?key|bearer |secret|password/i],
  ];
  it.each(forbidden)("no %s", (_, pattern) => {
    expect(text).not.toMatch(pattern);
  });

  it("no URL but the dataset's made-up .example hosts", () => {
    const urls = text.match(/https?:\/\/[^\s"'<>)]+/gi) ?? [];
    for (const url of urls)
      expect(new URL(url).hostname.endsWith(".example"), url).toBe(true);
  });
});

describe("the schema is strict about what the UI relies on", () => {
  type Raw = {
    emails: {
      id: string;
      tour: unknown;
      draft: unknown;
      documents: { fields: { region: { page: number } | null }[] }[];
      [key: string]: unknown;
    }[];
  };
  const raw = () => JSON.parse(readFileSync(FILE, "utf8")) as Raw;
  const invoice = (r: Raw) => r.emails.find((e) => e.id === "em-014")!;

  it("rejects an unknown field, a region off its page and a tour that is not eight", () => {
    const extra = raw();
    extra.emails[0]!.operationId = "x";
    expect(replaySchema.safeParse(extra).success).toBe(false);

    const off = raw();
    invoice(off).documents[0]!.fields[0]!.region!.page = 2;
    expect(replaySchema.safeParse(off).success).toBe(false);

    const tour = raw();
    tour.emails.find((e) => e.tour)!.tour = null;
    expect(replaySchema.safeParse(tour).success).toBe(false);
  });

  it("takes a drafted reply when one exists, and only a whole one", () => {
    const draft = {
      source: "recorded",
      to: "supplier",
      recipient: "accounts@alder-fasteners.example",
      subject: "INV-2041: unit price differs from Q-118",
      body: "Please reissue INV-2041 at the quoted 4.35.",
      citations: [],
      nextStep: "Put INV-2041 on hold in the ERP.",
    };
    const ok = raw();
    invoice(ok).draft = draft;
    expect(replaySchema.safeParse(ok).success).toBe(true);
    const bad = raw();
    invoice(bad).draft = { ...draft, sentAt: "2026-12-04T10:00:00+00:00" };
    expect(replaySchema.safeParse(bad).success).toBe(false);
  });
});
