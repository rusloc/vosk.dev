import { describe, expect, it } from "vitest";
import {
  CONTACT_SOURCE,
  contact,
  findContactPlaceholders,
  parseContactContent,
  withReplyTime,
} from "./contact";
import { contactShowcases } from "./contact-showcases";
import { showcases } from "./work";

describe("/contact content", () => {
  it("has no [bracketed] placeholder left (spec §10: the build fails on one)", () => {
    expect(findContactPlaceholders(CONTACT_SOURCE)).toEqual([]);
  });

  it("refuses copy that still holds a placeholder", () => {
    expect(() =>
      parseContactContent({ ...CONTACT_SOURCE, title: "Reply in [24 hours]" }),
    ).toThrow(/placeholders/);
  });

  it("keeps the prefill's trailing space, so the caret lands after the first sentence", () => {
    expect(contact.prefill.message).toBe("I saw the {title} demo. ");
  });

  it("says no reply time while the owner has not set one, and fills it once set", () => {
    const step = contact.nextSteps[0];
    expect(withReplyTime(step, "")).toBe("I reply with a few questions.");
    expect(withReplyTime(step, "one working day")).toBe(
      "I reply within one working day with a few questions.",
    );
    expect(withReplyTime(contact.sent.body, "", { email: "a@b.co" })).toBe(
      "I'll reply to a@b.co. A confirmation is on its way to you.",
    );
  });
});

describe("contactShowcases", () => {
  const map = contactShowcases();

  it("names every live showcase, generated from lib/work.ts", () => {
    expect(Object.keys(map).sort()).toEqual(
      showcases.map((s) => s.slug).sort(),
    );
    expect(map["pnl-suite"]).toEqual({
      title: "Management P&L report",
      topic: "powerbi",
    });
  });

  it("maps an n8n flow to automation and a report to Power BI / Fabric", () => {
    expect(map["invoice-pdf-parser"]?.topic).toBe("automation");
    expect(map["freight-sales-report"]?.topic).toBe("powerbi");
  });
});
