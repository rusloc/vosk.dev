import { describe, expect, it } from "vitest";
import { SOURCE_MAX, contactFrom, sourceFromUrl } from "./lead-source";
import { leadSourceSchema } from "./schema";

describe("sourceFromUrl", () => {
  it("keeps the path and the known tags, never the rest of the query", () => {
    const url = new URL(
      "https://vosk.dev/services/power-bi-consulting?utm_source=google&utm_medium=cpc&utm_campaign=uae-test&utm_term=power+bi+consultant&gclid=abc&email=a%40b.c",
    );
    expect(sourceFromUrl(url)).toEqual({
      landing_path: "/services/power-bi-consulting",
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "uae-test",
      utm_term: "power bi consultant",
      gclid: "abc",
    });
  });

  it("caps each value and skips empty tags", () => {
    const url = new URL(
      `https://vosk.dev/?utm_source=${"a".repeat(300)}&utm_medium=`,
    );
    const s = sourceFromUrl(url);
    expect(s.utm_source).toHaveLength(SOURCE_MAX);
    expect(s).not.toHaveProperty("utm_medium");
  });
});

describe("leadSourceSchema", () => {
  it("caps values, strips unknown keys and never fails", () => {
    const out = leadSourceSchema.parse({
      utm_term: ` ${"t".repeat(250)} `,
      utm_source: 42,
      utm_medium: "",
      extra: "dropped",
    });
    expect(out.utm_term).toHaveLength(SOURCE_MAX);
    expect(out.utm_source).toBeUndefined();
    expect(out.utm_medium).toBeUndefined();
    expect(out).not.toHaveProperty("extra");
  });
});

describe("the contact page's `from` (owner, 12-02)", () => {
  it("keeps a slug and drops anything else, never failing", () => {
    expect(leadSourceSchema.parse({ from: "pnl-suite" }).from).toBe(
      "pnl-suite",
    );
    for (const bad of ["PNL", "a b", "<x>", "-lead", "x".repeat(61), 7])
      expect(
        leadSourceSchema.parse({ from: bad }).from,
        String(bad),
      ).toBeUndefined();
  });
});

describe("contactFrom", () => {
  it("reads a slug from the query string and never the raw text", () => {
    expect(contactFrom("?from=pnl-suite&x=1")).toBe("pnl-suite");
    for (const bad of [
      "",
      "?from=",
      "?from=%3Cscript%3E",
      "?from=PNL",
      "?x=pnl",
    ])
      expect(contactFrom(bad), bad).toBeNull();
  });
});
