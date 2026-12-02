import { describe, expect, it } from "vitest";
import {
  about,
  CERTS_ON_PAGE,
  CLIENTS_ON_PAGE,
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
    bad.experience[1] = { ...bad.experience[1]!, years: "[2019 – 2023]" };
    expect(() => parseAbout(bad)).toThrow(/about\.experience\[1\]\.years/);
  });

  it("refuses an unknown field (strict schema)", () => {
    expect(() => parseAbout({ ...about, location: "Turkey" })).toThrow();
  });

  it("shows no Upwork link and no location", () => {
    const hrefs = about.contacts.map((c) => c.href).join(" ");
    expect(hrefs).not.toMatch(/upwork/i);
    expect(JSON.stringify(about)).not.toMatch(/turkey|istanbul/i);
  });

  it("keeps the meta description near 155 characters", () => {
    expect(about.seo.description.length).toBeLessThanOrEqual(160);
  });
});

describe("fitOnPage", () => {
  const list = (n: number) => Array.from({ length: n }, (_, i) => i);

  it("shows everything up to the cap", () => {
    expect(fitOnPage(list(16), CLIENTS_ON_PAGE)).toEqual({
      shown: list(16),
      more: 0,
    });
  });

  it("past the cap keeps the last slot for '+N more'", () => {
    const { shown, more } = fitOnPage(list(20), CLIENTS_ON_PAGE);
    expect(shown).toHaveLength(15);
    expect(more).toBe(5);
    expect(fitOnPage(list(9), CERTS_ON_PAGE)).toEqual({
      shown: list(7),
      more: 2,
    });
  });
});
