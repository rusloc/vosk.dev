import { describe, expect, it } from "vitest";
import {
  CONTACT_SOURCE,
  TOPICS,
  contact,
  findContactPlaceholders,
  messageForTopic,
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

  it("promises the owner's reply time (12-02): within a few hours", () => {
    expect(withReplyTime(contact.nextSteps[0])).toBe(
      "I reply within a few hours.",
    );
    expect(withReplyTime(contact.sent.body, { email: "a@b.co" })).toBe(
      "I'll reply to a@b.co within a few hours. A confirmation is on its way to you.",
    );
  });

  it("has under 10 topic pills, each with a template that has a blank to fill", () => {
    expect(TOPICS.length).toBeLessThan(10);
    for (const t of contact.topics) {
      expect(t.template, t.value).toContain("…");
      expect(t.template.split("\n").length, t.value).toBeGreaterThanOrEqual(2);
      expect(t.template.split("\n").length, t.value).toBeLessThanOrEqual(4);
    }
  });
});

describe("messageForTopic (the pill's template)", () => {
  const template = (v: (typeof TOPICS)[number]) =>
    contact.topics.find((t) => t.value === v)!.template;

  it("fills an empty or blank message", () => {
    expect(messageForTopic("", "powerbi")).toBe(template("powerbi"));
    expect(messageForTopic("  \n ", "fabric")).toBe(template("fabric"));
  });

  it("swaps a template nobody touched for the new topic's", () => {
    expect(messageForTopic(template("powerbi"), "automation")).toBe(
      template("automation"),
    );
  });

  it("keeps the same template as it is (nothing to change)", () => {
    expect(messageForTopic(template("powerbi"), "powerbi")).toBeNull();
  });

  it("keeps the visitor's own text, an edited template and the case-study prefill", () => {
    expect(messageForTopic("We need a sales dashboard.", "powerbi")).toBeNull();
    expect(
      messageForTopic(`${template("powerbi")} sales by region`, "fabric"),
    ).toBeNull();
    expect(
      messageForTopic("I saw the Management P&L report demo. ", "powerbi"),
    ).toBeNull();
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
      topic: "custom-report",
    });
  });

  it("maps each kind to a pill: Power BI, web report, n8n flow, data chat and AI agent", () => {
    expect(map["invoice-pdf-parser"]?.topic).toBe("automation");
    expect(map["freight-sales-report"]?.topic).toBe("powerbi");
    for (const s of showcases) {
      const topic = map[s.slug]?.topic;
      expect(topic && TOPICS.includes(topic), s.slug).toBe(true);
    }
  });
});
