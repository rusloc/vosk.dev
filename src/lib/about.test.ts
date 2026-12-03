import { describe, expect, it } from "vitest";
import {
  about,
  CERTS_ON_PAGE,
  findPlaceholders,
  fitOnPage,
  parseAbout,
} from "./about";

describe("/about content", () => {
  it("has no [bracketed] placeholder left (the build fails on one too)", () => {
    expect(findPlaceholders(about)).toEqual([]);
  });

  it("refuses a placeholder anywhere in the content", () => {
    const bad = structuredClone(about);
    bad.howWeWork[2] = { ...bad.howWeWork[2]!, text: "[a demo every N days]" };
    expect(() => parseAbout(bad)).toThrow(/about\.howWeWork\[2\]\.text/);
  });

  it("refuses an unknown field (strict schema)", () => {
    expect(() => parseAbout({ ...about, location: "Turkey" })).toThrow();
  });

  it("shows no Upwork link and no location", () => {
    const hrefs = about.contacts.map((c) => c.href).join(" ");
    expect(hrefs).not.toMatch(/upwork/i);
    expect(JSON.stringify(about)).not.toMatch(/turkey|istanbul/i);
  });

  it("never says freelance (owner, 11-19)", () => {
    expect(JSON.stringify(about)).not.toMatch(/freelanc/i);
  });

  it("keeps the meta description near 155 characters", () => {
    expect(about.seo.description.length).toBeLessThanOrEqual(160);
  });

  it("has the owner's subtitle and seven bold-lead points, verbatim (12-02, round 3)", () => {
    expect(about.role).toBe(
      "Microsoft Fabric & Power BI consultant, data engineer, AI agents & n8n automations",
    );
    expect(about.intro.map((p) => p.lead)).toEqual([
      "8+ years across industries.",
      "Microsoft Fabric & Power BI.",
      "Warehouses & lakehouses.",
      "Git & CI/CD.",
      "Semantic layers & ontologies.",
      "AI agents & chat with data.",
      "n8n automation for SMEs.",
    ]);
    // Only the apostrophe was fixed ("I ve" → "I've").
    expect(about.intro[0]!.text).toContain("I've been reviewing and building");
    expect(JSON.stringify(about.intro)).not.toMatch(/I ve/);
  });

  it("refuses a point without its bold lead (strict schema)", () => {
    const bad = structuredClone(about);
    bad.intro[1] = { lead: "", text: bad.intro[1]!.text };
    expect(() => parseAbout(bad)).toThrow();
  });

  it("lists the clients in the owner's order (12-02)", () => {
    expect(about.clients.map((c) => c.name)).toEqual([
      "X5 Group",
      "Realweb",
      "ISS Global Forwarding",
      "eapteka",
      "Citilink",
      "Evraz",
    ]);
  });

  it("links YouTube on the avatar and under the photo once a URL is set (the root for now, owner 12-02)", () => {
    const yt = about.contacts.find((c) => c.kind === "youtube");
    if (about.youtube) expect(yt?.href).toBe(about.youtube);
    else expect(yt).toBeUndefined();
  });
});

describe("fitOnPage", () => {
  const list = (n: number) => Array.from({ length: n }, (_, i) => i);

  it("shows everything up to the cap", () => {
    expect(fitOnPage(list(8), CERTS_ON_PAGE)).toEqual({
      shown: list(8),
      more: 0,
    });
  });

  it("past the cap keeps the last slot for '+N more'", () => {
    const { shown, more } = fitOnPage(list(20), CERTS_ON_PAGE);
    expect(shown).toHaveLength(7);
    expect(more).toBe(13);
    expect(fitOnPage(list(9), CERTS_ON_PAGE)).toEqual({
      shown: list(7),
      more: 2,
    });
  });
});
