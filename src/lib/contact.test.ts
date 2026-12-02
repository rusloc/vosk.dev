import { describe, expect, it } from "vitest";
import {
  CONTACT_SOURCE,
  TOPICS,
  contact,
  cleanName,
  findContactPlaceholders,
  isBareTemplate,
  messageForName,
  messageForTopic,
  parseContactContent,
  prefillMessage,
  topicMessage,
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
    const message = prefillMessage("Management P&L report");
    expect(message).not.toContain("…");
    expect(message).not.toMatch(/[{}]/);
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
    for (const t of contact.topics.filter((t) => !t.needsText))
      for (const name of ["", "Josh"]) {
        const message = topicMessage(t.value, name);
        expect(message, t.value).not.toMatch(/…|\.\.\.|[{}]/);
        const r = contactSchema.safeParse({
          email: "a@example.com",
          topic: t.value,
          message,
        });
        expect(r.success, `${t.value} ${name}`).toBe(true);
      }
  });
});

describe("auto texts are each their own (round 6)", () => {
  const sentences = (m: string) =>
    m
      .trim()
      .split(/(?<=[.?!])\s+/)
      .filter(Boolean);
  const all = (name: string) => [
    ...TOPICS.map((t) => topicMessage(t, name)),
    prefillMessage("Management P&L report", name),
  ];

  it.each(["", "Josh"])(
    "no two share a first or a last sentence (name %j)",
    (name) => {
      const texts = all(name);
      const firsts = texts.map((m) => sentences(m)[0]);
      const lasts = texts.map((m) => sentences(m).at(-1));
      expect(new Set(firsts).size).toBe(texts.length);
      expect(new Set(lasts).size).toBe(texts.length);
    },
  );

  it("drops round 5's one closing ask", () => {
    for (const m of all(""))
      expect(m).not.toContain("Can we set up a quick call to talk it through?");
  });

  it("says what a client typically wants for the topic", () => {
    expect(topicMessage("fabric")).toMatch(/Microsoft Fabric.*lakehouse/);
    expect(topicMessage("powerbi")).toMatch(/Power BI report.*key metrics/);
    expect(topicMessage("git-cicd")).toMatch(/Git.*pipeline/);
    expect(topicMessage("automation")).toMatch(/n8n.*routine manual task/);
    expect(topicMessage("ai-agent")).toMatch(/plain language/);
  });

  it("names no price or number (lib/pricing.ts is the only price source)", () => {
    // A digit inside a word ("n8n") is a name, not a number.
    for (const m of all("")) expect(m).not.toMatch(/\$|\b\d/);
  });
});

describe("the visitor's name in the auto text (round 6)", () => {
  it("leaves a blank name out and introduces a given one", () => {
    expect(topicMessage("fabric", "")).toMatch(/^Hi Kirill, I'd like/);
    expect(topicMessage("fabric", "   ")).toBe(topicMessage("fabric"));
    expect(topicMessage("fabric", "Josh")).toMatch(
      /^Hi Kirill, Josh here\. I'd like/,
    );
    expect(topicMessage("powerbi", " Josh ")).toMatch(
      /^Hello Kirill, this is Josh\. I need/,
    );
    expect(prefillMessage("Management P&L report", "Ann Lee")).toMatch(
      /^Hi Kirill, this is Ann Lee\. I saw the Management P&L report demo/,
    );
    expect(topicMessage("other", "Josh")).toBe(
      "Hey, Josh here. I'd like to ask about: ",
    );
  });

  it("cleans the name: one line, no angle brackets, at most 60 characters", () => {
    expect(cleanName("  Jo\n  <b>Smith</b> ")).toBe("Jo bSmith/b");
    expect(cleanName("x".repeat(100))).toHaveLength(60);
    expect(cleanName(undefined)).toBe("");
  });

  it("re-renders an untouched auto text when the name changes, or is cleared", () => {
    const blank = topicMessage("automation");
    expect(messageForName(blank, "", "J")).toBe(
      topicMessage("automation", "J"),
    );
    expect(messageForName(topicMessage("automation", "J"), "J", "Josh")).toBe(
      topicMessage("automation", "Josh"),
    );
    expect(messageForName(topicMessage("automation", "Josh"), "Josh", "")).toBe(
      blank,
    );
    // A trailing space changes nothing in the text.
    expect(
      messageForName(topicMessage("automation", "Josh"), "Josh", "Josh "),
    ).toBeNull();
    // The case study's text too, when its title is known.
    const title = "Management P&L report";
    expect(messageForName(prefillMessage(title), "", "Ann", title)).toBe(
      prefillMessage(title, "Ann"),
    );
  });

  it("keeps an edited body and an empty one as they are", () => {
    expect(
      messageForName(`${topicMessage("fabric", "Josh")} Soon.`, "Josh", "Jo"),
    ).toBeNull();
    expect(messageForName("We need a dashboard.", "", "Josh")).toBeNull();
    expect(messageForName("", "", "Josh")).toBeNull();
  });

  it("a pill uses the name, and swaps only a text rendered for that name", () => {
    expect(messageForTopic("", "fabric", "Josh")).toBe(
      topicMessage("fabric", "Josh"),
    );
    expect(
      messageForTopic(topicMessage("fabric", "Josh"), "powerbi", "Josh"),
    ).toBe(topicMessage("powerbi", "Josh"));
    expect(
      messageForTopic(
        `${topicMessage("fabric", "Josh")} By March.`,
        "powerbi",
        "Josh",
      ),
    ).toBeNull();
  });

  it("refuses the Other opening bare with any name, and sends it with words", () => {
    const parse = (message: string, name: string) =>
      contactSchema.safeParse({
        email: "a@example.com",
        topic: "other",
        name,
        message,
      });
    for (const name of ["Josh", "Ann Lee-Smith", "J. R."]) {
      const bare = topicMessage("other", name);
      expect(isBareTemplate(bare), name).toBe(true);
      expect(parse(bare, name).success, name).toBe(false);
      expect(parse(`${bare}a Looker migration`, name).success, name).toBe(true);
    }
  });
});

describe("the Other pill (round 5)", () => {
  const other = { template: topicMessage("other") };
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
  const template = (v: (typeof TOPICS)[number]) => topicMessage(v);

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
      messageForTopic(prefillMessage("Management P&L report"), "powerbi"),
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
