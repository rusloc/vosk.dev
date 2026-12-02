import { describe, expect, it } from "vitest";
import {
  CONTACT_SOURCE,
  TOPICS,
  contact,
  fill,
  findContactPlaceholders,
  isBareTemplate,
  messageForTopic,
  parseContactContent,
  topicNeedsText,
  withReplyTime,
} from "./contact";
import { contactSchema } from "./schema";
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

  it("makes the case-study prefill a whole message, sendable with only an email (round 5)", () => {
    const message = fill(contact.prefill.message, {
      title: "Management P&L report",
    });
    expect(message).not.toContain("…");
    expect(
      contactSchema.safeParse({ email: "a@example.com", message }).success,
    ).toBe(true);
  });

  it("promises the owner's reply time (12-02): within a few hours", () => {
    expect(withReplyTime(contact.nextSteps[0])).toBe(
      "I reply within a few hours.",
    );
    expect(withReplyTime(contact.sent.body, { email: "a@b.co" })).toBe(
      "I'll reply to a@b.co within a few hours. A confirmation is on its way to you.",
    );
  });

  it("has 9 topic pills, under 10, with Other last (round 5)", () => {
    expect(TOPICS.length).toBe(9);
    expect(TOPICS.at(-1)).toBe("other");
    expect(contact.topics.map((t) => t.value)).toEqual([...TOPICS]);
  });

  it("gives every pill but Other a whole message: no blanks, sendable with only an email (round 5)", () => {
    for (const t of contact.topics.filter((t) => !t.needsText)) {
      expect(t.template, t.value).not.toMatch(/…|\.\.\./);
      const r = contactSchema.safeParse({
        email: "a@example.com",
        topic: t.value,
        message: t.template,
      });
      expect(r.success, t.value).toBe(true);
    }
  });
});

describe("the Other pill (round 5)", () => {
  const other = contact.topics.find((t) => t.value === "other")!;
  const parse = (message: string) =>
    contactSchema.safeParse({
      email: "a@example.com",
      topic: "other",
      message,
    });

  it("opens a sentence with a trailing space for the caret, and only it needs text", () => {
    expect(other.template).toBe("Hey, I'd like to ask about: ");
    expect(TOPICS.filter(topicNeedsText)).toEqual(["other"]);
  });

  it("refuses the untouched opening, also trimmed, with its own error", () => {
    for (const message of [
      other.template,
      other.template.trim(),
      `  ${other.template}\n`,
    ]) {
      expect(isBareTemplate(message)).toBe(true);
      const r = parse(message);
      expect(r.success).toBe(false);
      if (!r.success)
        expect(r.error.issues[0]?.message).toBe(contact.errors.messageOther);
    }
  });

  it("sends the opening once the visitor adds their words", () => {
    expect(parse(`${other.template}a Looker Studio migration`).success).toBe(
      true,
    );
    expect(isBareTemplate("We need a sales dashboard.")).toBe(false);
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
    expect(messageForTopic(template("powerbi"), "other")).toBe(
      template("other"),
    );
    // The Other opening, even with its trailing space gone, is still a template.
    expect(messageForTopic(template("other").trim(), "fabric")).toBe(
      template("fabric"),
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
      messageForTopic(`${template("other")}a migration`, "powerbi"),
    ).toBeNull();
    expect(
      messageForTopic(
        fill(contact.prefill.message, { title: "Management P&L report" }),
        "powerbi",
      ),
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
