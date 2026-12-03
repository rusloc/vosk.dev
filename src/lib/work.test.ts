import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The Tidewell data chat showcase stays hidden until its three server settings are set (lib/ceo-digest/config.ts)
 * and the chat is on (CHAT_ENABLED = "1", 11-17: the page's main button is Ask AI), so the code can ship before the
 * setup. `showcases` is computed when lib/work.ts loads, so each case stubs the env
 * and takes a fresh module registry (`vi.resetModules()` + a dynamic `import()`), as lib/cube.test.ts does.
 */

const KEYS = [
  "CEO_DIGEST_DATABASE_URL",
  "N8N_DIGEST_WEBHOOK_URL",
  "N8N_DIGEST_WEBHOOK_SECRET",
  "CHAT_ENABLED",
] as const;

const SET: Record<(typeof KEYS)[number], string> = {
  CEO_DIGEST_DATABASE_URL: "postgres://reader:pw@db.example.test:5432/postgres",
  N8N_DIGEST_WEBHOOK_URL: "https://n8n.example.test/webhook/digest",
  N8N_DIGEST_WEBHOOK_SECRET: "s3cret-value",
  CHAT_ENABLED: "1",
};

/** Office cost is listed only with its sheet route set (owner, 12-03 evening): its two settings, for the whole-list checks. */
const OFFICE_COST_SHEET = {
  OFFICE_COST_VISITOR_SHEET_ID: "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcd",
  OFFICE_COST_TEMPLATE_SHEET_URL:
    "https://docs.google.com/spreadsheets/d/1TemplateTemplateTemplate/edit?usp=sharing",
};

/** `supplierInbox`: SUPPLIER_INBOX_ENABLED, the Supplier Inbox Copilot's own switch (12-01), off unless asked for. */
async function loadWork(env: Partial<typeof SET>, supplierInbox = "") {
  vi.resetModules();
  for (const key of KEYS) vi.stubEnv(key, env[key] ?? "");
  vi.stubEnv("SUPPLIER_INBOX_ENABLED", supplierInbox);
  return import("./work");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the ceo-digest showcase gate", () => {
  it("is hidden everywhere while nothing is set", async () => {
    const work = await loadWork({});
    expect(work.getShowcase("ceo-digest")).toBeUndefined();
    expect(work.getShowcaseSlugs()).not.toContain("ceo-digest");
    expect(work.getIndexableShowcaseSlugs()).not.toContain("ceo-digest");
    expect(work.showcases.map((s) => s.slug)).not.toContain("ceo-digest");
  });

  it.each(KEYS)("is hidden while only %s is missing", async (missing) => {
    const work = await loadWork({ ...SET, [missing]: undefined });
    expect(work.getShowcaseSlugs()).not.toContain("ceo-digest");
  });

  it("is hidden while the chat is off, even with the three settings in place", async () => {
    const work = await loadWork({ ...SET, CHAT_ENABLED: "0" });
    expect(work.getShowcaseSlugs()).not.toContain("ceo-digest");
    expect(work.getIndexableShowcaseSlugs()).not.toContain("ceo-digest");
  });

  it("is listed once all three are set and the chat is on, as an automation entry with a chat", async () => {
    const work = await loadWork(SET);
    expect(work.getShowcaseSlugs()).toContain("ceo-digest");
    expect(work.getIndexableShowcaseSlugs()).toContain("ceo-digest");
    const entry = work.getShowcase("ceo-digest");
    expect(entry?.platform).toBe("automation");
    const view = entry && work.localize(entry, "en");
    expect(view).toMatchObject({
      platform: "automation",
      workflow: "ceo-digest-email",
      chat: "ceo-digest",
    });
    expect(view?.details.length).toBe(3);
  });

  it("the other n8n showcases never depend on those settings", async () => {
    const work = await loadWork({});
    expect(work.getShowcaseSlugs()).toEqual(
      expect.arrayContaining(["inbox-to-sheet-ai", "invoice-pdf-parser"]),
    );
  });

  it("a webhook URL that is not https fails loudly", async () => {
    await expect(
      loadWork({ ...SET, N8N_DIGEST_WEBHOOK_URL: "http://n8n.example.test/x" }),
    ).rejects.toThrow();
  });
});

describe("the supplier inbox showcase gate (12-01)", () => {
  it("is hidden everywhere while SUPPLIER_INBOX_ENABLED is unset or not 1", async () => {
    for (const flag of ["", "0", "true"]) {
      const work = await loadWork(SET, flag);
      expect(work.getShowcase("supplier-inbox"), flag).toBeUndefined();
      expect(work.getShowcaseSlugs()).not.toContain("supplier-inbox");
      expect(work.getIndexableShowcaseSlugs()).not.toContain("supplier-inbox");
    }
  });

  it("is listed as an agent entry with its steps once the switch is 1", async () => {
    const work = await loadWork({}, "1");
    expect(work.getShowcaseSlugs()).toContain("supplier-inbox");
    expect(work.getIndexableShowcaseSlugs()).toContain("supplier-inbox");
    const view = work.localize(work.getShowcase("supplier-inbox")!, "en");
    expect(view).toMatchObject({ platform: "agent", agent: "supplier-inbox" });
    expect(view.platform === "agent" && view.steps.length).toBe(3);
  });
});

describe("the office cost showcase gate (12-03)", () => {
  const URL = "postgres://r:pw@db.example.test:5432/postgres";

  const SHEET = OFFICE_COST_SHEET;
  const SHEET_ID = SHEET.OFFICE_COST_VISITOR_SHEET_ID;
  const TEMPLATE = SHEET.OFFICE_COST_TEMPLATE_SHEET_URL;
  const SUMMARY =
    "https://docs.google.com/spreadsheets/d/1SummarySummarySummary/edit#gid=0";
  /** The sheet route's settings (lib/env.ts): the entry is listed only with the first two set (owner, 12-03 evening). */
  const stubSheet = (env: Partial<Record<string, string>>) => {
    for (const key of [
      "OFFICE_COST_VISITOR_SHEET_ID",
      "OFFICE_COST_TEMPLATE_SHEET_URL",
      "OFFICE_COST_SUMMARY_SHEET_URL",
    ])
      vi.stubEnv(key, env[key] ?? "");
  };

  describe("its test steps (owner, 12-03: visitors' rows go to a public sheet)", () => {
    const flowWith = async (env: Partial<Record<string, string>>) => {
      vi.stubEnv("OFFICE_COST_DATABASE_URL", URL);
      stubSheet(env);
      const work = await loadWork({});
      const view = work.localize(work.getShowcase("office-cost")!, "en");
      if (view.platform !== "automation") throw new Error("not an automation");
      return view.test;
    };

    it("are the sheet path once the template link and the visitor sheet id are set", async () => {
      const test = await flowWith({
        OFFICE_COST_VISITOR_SHEET_ID: SHEET_ID,
        OFFICE_COST_TEMPLATE_SHEET_URL: TEMPLATE,
        OFFICE_COST_SUMMARY_SHEET_URL: SUMMARY,
      });
      expect(test.flow.map((s) => s.label)).toEqual([
        "Template",
        "Add rows",
        "Email",
        "Reply",
        "Report",
      ]);
      expect(test.flow.map((s) => s.link?.href)).toEqual([
        TEMPLATE,
        undefined,
        undefined,
        SUMMARY,
        undefined,
      ]);
      expect(test.flow.at(-1)!.action).toBe("report");
      expect(test.flow.at(-1)!.text).toContain("Visitor counts");
      expect(test.flow[2]!.text).toContain("{email}");
      expect(test.steps).toEqual(test.flow.map((s) => s.text));
      // the visitor sheet's id itself is never in the page's copy
      expect(JSON.stringify(test)).not.toContain(SHEET_ID);

      const noSummary = await flowWith({
        OFFICE_COST_VISITOR_SHEET_ID: SHEET_ID,
        OFFICE_COST_TEMPLATE_SHEET_URL: TEMPLATE,
      });
      expect(noSummary.flow.map((s) => s.link?.href)).toEqual([
        TEMPLATE,
        undefined,
        undefined,
        undefined,
        undefined,
      ]);
    });

    it("a sheet setting that is not a Google Sheets link or id fails loudly", async () => {
      await expect(
        flowWith({
          OFFICE_COST_TEMPLATE_SHEET_URL:
            "https://evil.example/spreadsheets/d/x",
        }),
      ).rejects.toThrow();
      await expect(
        flowWith({
          OFFICE_COST_SUMMARY_SHEET_URL:
            "http://docs.google.com/spreadsheets/d/x",
        }),
      ).rejects.toThrow();
      await expect(
        flowWith({ OFFICE_COST_TEMPLATE_SHEET_URL: "javascript:alert(1)" }),
      ).rejects.toThrow();
      await expect(
        flowWith({ OFFICE_COST_VISITOR_SHEET_ID: "short" }),
      ).rejects.toThrow();
      await expect(
        flowWith({ OFFICE_COST_VISITOR_SHEET_ID: `${SHEET_ID}/../x` }),
      ).rejects.toThrow();
    });
  });

  it("is hidden everywhere while OFFICE_COST_DATABASE_URL is unset", async () => {
    vi.stubEnv("OFFICE_COST_DATABASE_URL", "");
    stubSheet({ ...SHEET, OFFICE_COST_SUMMARY_SHEET_URL: SUMMARY });
    const work = await loadWork(SET, "1");
    expect(work.getShowcase("office-cost")).toBeUndefined();
    expect(work.getShowcaseSlugs()).not.toContain("office-cost");
    expect(work.getIndexableShowcaseSlugs()).not.toContain("office-cost");
  });

  // Owner, 12-03 evening: off the site until the Google Sheets route goes live, i.e. until its two settings are set.
  it("is hidden everywhere while the reader URL is set but the sheet route is not, or only half of it", async () => {
    for (const sheet of [
      {},
      { OFFICE_COST_TEMPLATE_SHEET_URL: TEMPLATE },
      { OFFICE_COST_VISITOR_SHEET_ID: SHEET_ID },
      {
        OFFICE_COST_VISITOR_SHEET_ID: SHEET_ID,
        OFFICE_COST_SUMMARY_SHEET_URL: SUMMARY,
      },
    ]) {
      vi.stubEnv("OFFICE_COST_DATABASE_URL", URL);
      stubSheet(sheet);
      const work = await loadWork(SET, "1");
      const set = JSON.stringify(Object.keys(sheet));
      expect(work.getShowcase("office-cost"), set).toBeUndefined();
      expect(work.showcases.map((s) => s.slug)).not.toContain("office-cost");
      expect(work.getShowcaseSlugs(), set).not.toContain("office-cost");
      expect(work.getIndexableShowcaseSlugs()).not.toContain("office-cost");
    }
  });

  it("is listed once the reader URL and the sheet route are set, as an automation entry with a web report and its sample files", async () => {
    vi.stubEnv("OFFICE_COST_DATABASE_URL", URL);
    stubSheet(SHEET);
    // nothing else: it does not depend on the chat or the other showcases' settings
    const work = await loadWork({});
    expect(work.getIndexableShowcaseSlugs()).toContain("office-cost");
    const view = work.localize(work.getShowcase("office-cost")!, "en");
    expect(view).toMatchObject({
      platform: "automation",
      workflow: "office-cost",
      report: "office-cost",
    });
    if (view.platform !== "automation") throw new Error("not an automation");
    // the same demo inbox as the other live workflows
    const parser = work.localize(work.getShowcase("invoice-pdf-parser")!, "en");
    expect(parser.platform === "automation" && parser.test.email).toBe(
      view.test.email,
    );
    for (const sample of view.test.samples ?? []) {
      expect(sample.name, sample.href).toBeTruthy();
      expect(
        existsSync(join(process.cwd(), "public", sample.href)),
        sample.href,
      ).toBe(true);
    }
  });

  it("the other n8n showcases keep no web report and stay listed without it", async () => {
    vi.stubEnv("OFFICE_COST_DATABASE_URL", "");
    const work = await loadWork({});
    const parser = work.localize(work.getShowcase("invoice-pdf-parser")!, "en");
    expect(parser.platform === "automation" && parser.report).toBeUndefined();
  });
});

describe("the n8n canvas", () => {
  it("a flow whose export is missing reads as absent, not as a failure", async () => {
    const { hasN8nFlow } = await import("./n8n-flows");
    expect(await hasN8nFlow("inbox-to-sheet")).toBe(true);
    expect(await hasN8nFlow("invoice-pdf-to-sheet")).toBe(true);
    // true once data/n8n/ceo-digest-email.json is exported; either way the call must not throw
    expect(typeof (await hasN8nFlow("ceo-digest-email"))).toBe("boolean");
    expect(typeof (await hasN8nFlow("office-cost"))).toBe("boolean");
  });
});

describe("search snippets (11-17 SEO check)", () => {
  // 140–160 since the item page redesign (SPEC §11, 12-02); every entry, the gated ones included.
  it("every listed showcase has a 140–160 character description and says where its figures come from", async () => {
    vi.stubEnv(
      "CASHFLOW_DATABASE_URL",
      "postgres://r:pw@db.example.test:5432/postgres",
    );
    vi.stubEnv(
      "OFFICE_COST_DATABASE_URL",
      "postgres://r:pw@db.example.test:5432/postgres",
    );
    for (const [key, value] of Object.entries(OFFICE_COST_SHEET))
      vi.stubEnv(key, value);
    const work = await loadWork(SET, "1");
    expect(work.getShowcaseSlugs()).toContain("office-cost");
    for (const s of work.showcases) {
      const view = work.localize(s, "en");
      const text = view.description ?? view.summary;
      expect(text.length, s.slug).toBeGreaterThanOrEqual(140);
      expect(text.length, s.slug).toBeLessThanOrEqual(160);
      expect(["synthetic", "client", "anonymised"], s.slug).toContain(
        view.data,
      );
    }
  });
});

describe("showcase page text", () => {
  // Owner, 11-25: every page fits one screen, so each showcase says three things in one sentence each: what the report
  // is about, its metrics, the tech under the hood.
  it("has three one-sentence bullets per showcase", async () => {
    vi.stubEnv(
      "OFFICE_COST_DATABASE_URL",
      "postgres://r:pw@db.example.test:5432/postgres",
    );
    for (const [key, value] of Object.entries(OFFICE_COST_SHEET))
      vi.stubEnv(key, value);
    const work = await loadWork(SET, "1");
    const slugs = work.getShowcaseSlugs();
    expect(slugs).toContain("office-cost");
    expect(slugs.length).toBeGreaterThan(5);
    for (const slug of slugs) {
      const { details } = work.localize(work.getShowcase(slug)!, "en");
      expect(details, slug).toHaveLength(3);
      for (const point of details)
        expect(point.match(/[.!?](\s|$)/g), `${slug}: ${point}`).toHaveLength(
          1,
        );
    }
  });
});
