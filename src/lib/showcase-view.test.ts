import { afterEach, describe, expect, it, vi } from "vitest";
import { DELIVERY, PRICE } from "./pricing";
import { assertNoPlaceholders, findPlaceholders } from "./showcase-pages";

/**
 * The showcase item page's view (redesign 12-02, SPEC `.log/report/page - showcase/`). Every gate is switched on so
 * each entry, hidden or not, is built; `showcases` is computed when lib/work.ts loads, hence the fresh registry.
 */
const OFFICE_COST_TEMPLATE =
  "https://docs.google.com/spreadsheets/d/1TemplateTemplateTemplate/edit?usp=sharing";

async function loadAll() {
  vi.resetModules();
  const on: Record<string, string> = {
    CEO_DIGEST_DATABASE_URL:
      "postgres://reader:pw@db.example.test:5432/postgres",
    N8N_DIGEST_WEBHOOK_URL: "https://n8n.example.test/webhook/digest",
    N8N_DIGEST_WEBHOOK_SECRET: "s3cret-value",
    CHAT_ENABLED: "1",
    SUPPLIER_INBOX_ENABLED: "1",
    CASHFLOW_DATABASE_URL: "postgres://r:pw@db.example.test:5432/postgres",
    OFFICE_COST_DATABASE_URL: "postgres://r:pw@db.example.test:5432/postgres",
    // Office cost is listed only with its sheet route set (owner, 12-03 evening)
    OFFICE_COST_VISITOR_SHEET_ID: "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcd",
    OFFICE_COST_TEMPLATE_SHEET_URL: OFFICE_COST_TEMPLATE,
    CUBE_API_URL: "https://cube.example.test/cubejs-api/v1",
    CUBE_API_SECRET: "cube-secret",
  };
  for (const [k, v] of Object.entries(on)) vi.stubEnv(k, v);
  const work = await import("./work");
  const view = await import("./showcase-view");
  const all = work.showcases.map((s) => work.localize(s, "en"));
  return { work, view, all };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the item view, for every showcase", () => {
  it("builds with no placeholder, a short enough title and clean At a glance rows", async () => {
    const { view, all } = await loadAll();
    expect(all.length).toBeGreaterThan(10);
    for (const s of all) {
      const v = view.buildShowcaseView(s, { webLive: true, chat: null });
      expect(`${v.seoTitle} | Kirill Vosk`.length, s.slug).toBeLessThanOrEqual(
        60,
      );
      expect(v.glance.length, s.slug).toBeLessThanOrEqual(6);
      for (const row of v.glance) {
        expect(row.value.trim(), `${s.slug}: ${row.label}`).not.toBe("");
        expect(row.value, s.slug).not.toMatch(/undefined|null/);
      }
      // Cost and Speed (owner, 12-02: round 4, split in round 5): the starting prices and delivery terms of
      // lib/pricing.ts
      const value = (label: string) =>
        v.glance.find((r) => r.label === label)?.value;
      expect(
        s.platform === "automation" && s.slug !== "office-cost"
          ? [PRICE.automation.label]
          : [PRICE.small.label, PRICE.medium.label, PRICE.large.label],
        s.slug,
      ).toContain(value("Cost"));
      expect(Object.values(DELIVERY), s.slug).toContain(value("Speed"));
      expect(value("Estimated cost & delivery"), s.slug).toBeUndefined();
      expect(v.about, s.slug).toHaveLength(3);
      // "Try it yourself", the icon line under the bullets: every n8n demo, no other kind (owner, 12-03)
      if (v.kind === "automation")
        expect(v.testFlow.length, s.slug).toBeGreaterThanOrEqual(3);
      else expect(v.testFlow, s.slug).toEqual([]);
      expect(v.faq.length, s.slug).toBeGreaterThanOrEqual(2);
      expect(v.faq.length, s.slug).toBeLessThanOrEqual(4);
      expect(v.chips.length, s.slug).toBeLessThanOrEqual(2);
      expect(v.caseStudy.pipeline.length, s.slug).toBeGreaterThan(0);
      if (v.kind === "automation")
        expect(v.workflowSteps.length, s.slug).toBeGreaterThanOrEqual(3);
    }
  });

  it("prices by the owner's map: by size, any automation at the automation floor (owner, 12-02)", async () => {
    const { estimate } = await import("./showcase-pages");
    for (const size of ["small", "medium", "large"] as const) {
      expect(estimate(size, false)).toEqual({
        cost: PRICE[size].label,
        speed: DELIVERY[size],
      });
      expect(estimate(size, true)).toEqual({
        cost: PRICE.automation.label,
        speed: DELIVERY[size],
      });
    }
    const { view, all } = await loadAll();
    // the two rows, in order, right after Stack
    const rows = (slug: string) => {
      const glance = view.buildShowcaseView(
        all.find((s) => s.slug === slug)!,
        {
          webLive: true,
          chat: null,
        },
      ).glance;
      const at = glance.findIndex((r) => r.label === "Cost");
      expect(glance[at - 1]?.label, slug).toBe("Stack");
      expect(glance[at + 1]?.label, slug).toBe("Speed");
      return `${glance[at]?.value} | ${glance[at + 1]?.value}`;
    };
    const row = (price: string, speed: string) => `${price} | ${speed}`;
    expect(rows("inbox-to-sheet-ai")).toBe(
      row(PRICE.automation.label, DELIVERY.small),
    );
    expect(rows("ceo-digest")).toBe(
      row(PRICE.automation.label, DELIVERY.large),
    );
    // an automation that opts into its size (owner, 12-03): the medium floor, not the automation one
    expect(rows("office-cost")).toBe(row(PRICE.medium.label, DELIVERY.medium));
    expect(rows("invoice-pdf-parser")).toBe(
      row(PRICE.automation.label, DELIVERY.medium),
    );
    expect(rows("pnl-suite")).toBe(row(PRICE.large.label, DELIVERY.large));
    expect(rows("freight-sales-report")).toBe(
      row(PRICE.medium.label, DELIVERY.medium),
    );
  });

  it("maps platforms to kinds (owner, 12-02)", async () => {
    const { view, all } = await loadAll();
    const kind = (slug: string) =>
      view.itemKind(all.find((s) => s.slug === slug)!);
    expect(kind("freight-sales-report")).toBe("powerbi"); // js + Power BI
    expect(kind("pnl-suite")).toBe("web-report"); // js, no Power BI link yet
    expect(kind("online-sales-cube")).toBe("web-report");
    expect(kind("ceo-digest")).toBe("automation");
    expect(kind("supplier-inbox")).toBe("agent");
  });

  it("a two-format report says so, and a JS report whose data is not wired is Power BI only", async () => {
    const { view, all } = await loadAll();
    const freight = all.find((s) => s.slug === "freight-sales-report")!;
    const both = view.buildShowcaseView(freight, { webLive: true, chat: null });
    expect(both.powerBi && both.web).toBeTruthy();
    expect(both.glance[0]).toEqual({
      label: "Format",
      value: "Power BI + web report",
    });
    expect(both.faq.map((f) => f.q)).toContain(
      "Power BI or web report: which do I need?",
    );
    const pbiOnly = view.buildShowcaseView(freight, {
      webLive: false,
      chat: null,
    });
    expect(pbiOnly.web).toBe(false);
    expect(pbiOnly.glance[0]!.value).toBe("Power BI");
  });

  it("gives every n8n demo its test as an icon line, and a report none (owner, 12-03)", async () => {
    const { view, all } = await loadAll();
    const flowOf = (slug: string, chat: "report" | "data" | null = null) =>
      view.buildShowcaseView(
        all.find((s) => s.slug === slug)!,
        {
          webLive: true,
          chat,
        },
      ).testFlow;
    expect(flowOf("pnl-suite", "report")).toEqual([]);
    const digest = flowOf("ceo-digest", "data");
    expect(digest.map((s) => s.label)).toEqual(["Ask", "Email me", "Report"]);
    expect(digest[0]!.action).toBe("chat");
    expect(flowOf("inbox-to-sheet-ai").map((s) => s.label)).toEqual([
      "Email",
      "Reply",
      "Sheet",
    ]);
    const parser = flowOf("invoice-pdf-parser");
    expect(parser.map((s) => s.label)).toEqual(["Download", "Email", "Reply"]);
    expect(parser[0]!.action).toBe("samples");
    // one source: each entry's steps are its flow's descriptions, and a step's label is unique (the line's React key)
    for (const s of all) {
      if (s.platform !== "automation") continue;
      expect(s.test.steps, s.slug).toEqual(s.test.flow.map((x) => x.text));
      expect(new Set(s.test.flow.map((x) => x.label)).size, s.slug).toBe(
        s.test.flow.length,
      );
    }
  });

  it("Office cost: the test is the page's icon line, and the cost FAQ agrees with its Cost row (owner, 12-03)", async () => {
    const { view, all } = await loadAll();
    const office = all.find((s) => s.slug === "office-cost")!;
    const v = view.buildShowcaseView(office, { webLive: true, chat: null });
    expect(v.testFlow.map((s) => s.label)).toEqual([
      "Template",
      "Add rows",
      "Email",
      "Reply",
      "Report",
    ]);
    expect(v.testFlow[0]!.link?.href).toBe(OFFICE_COST_TEMPLATE);
    expect(v.testFlow.at(-1)!.action).toBe("report");
    // one source: the entry's steps are the flow's descriptions
    if (office.platform !== "automation") throw new Error("not an automation");
    expect(office.test.steps).toEqual(v.testFlow.map((s) => s.text));
    const cost = v.faq.find((f) => /cost/i.test(f.q))!.a;
    expect(cost).toContain(PRICE.medium.label);
    expect(cost.startsWith("A build like this is a medium project")).toBe(true);
    // no web report: no step that opens it
    const off = view.buildShowcaseView(office, { webLive: false, chat: null });
    expect(off.testFlow.map((s) => s.action)).not.toContain("report");
    // the other n8n demos keep the automation floor's answer
    const parser = all.find((s) => s.slug === "invoice-pdf-parser")!;
    const p = view.buildShowcaseView(parser, { webLive: true, chat: null });
    expect(p.faq.find((f) => /cost/i.test(f.q))!.a).not.toContain(
      "A build like this is",
    );
  });

  it("picks two related items: its own picks, then the same kind, never itself", async () => {
    const { view, all } = await loadAll();
    for (const s of all) {
      const r = view.relatedShowcases(s, all);
      expect(r, s.slug).toHaveLength(2);
      expect(
        r.map((x) => x.slug),
        s.slug,
      ).not.toContain(s.slug);
      expect(new Set(r.map((x) => x.slug)).size).toBe(2);
    }
    const pnl = all.find((s) => s.slug === "pnl-suite")!;
    expect(view.relatedShowcases(pnl, all).map((x) => x.slug)).toEqual([
      "executive-dashboard",
      "freight-sales-report",
    ]);
    const inbox = all.find((s) => s.slug === "inbox-to-sheet-ai")!;
    for (const r of view.relatedShowcases(inbox, all))
      expect(view.itemKind(r)).toBe("automation");
  });
});

describe("placeholders never ship (SPEC §7)", () => {
  it("finds a bracketed placeholder anywhere in the content", () => {
    expect(
      findPlaceholders({
        glance: [{ label: "Time to build", value: "[N weeks]" }],
      }),
    ).toEqual(["glance[0].value: [N weeks]"]);
    expect(findPlaceholders({ a: "No brackets here", b: ["(fine)"] })).toEqual(
      [],
    );
  });

  it("fails outside dev (the build, the tests)", () => {
    expect(() =>
      assertNoPlaceholders({ faq: "Yes. [Which sources.]" }, "x"),
    ).toThrow(/placeholder/);
  });
});
