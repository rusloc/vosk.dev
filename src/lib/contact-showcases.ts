import type { ContactShowcaseMap, Topic } from "./contact";
import { itemKind } from "./showcase-view";
import { localize, showcases, type LocalizedShowcase } from "./work";

/**
 * Showcase slug → the title and topic the contact form shows for `/contact?from={slug}` (spec §3 "Prefill from case
 * studies"), generated from `lib/work.ts`, so a new or renamed case study needs no edit here. Only the showcases live
 * on the site are in it. Server-only in effect, like `work.ts`: the page passes the map to the form as a prop.
 *
 * The topic follows the item's kind (`contact.json` `prefill.topicByKind`, widened with the round-4 pills, 12-02): a
 * Power BI report → "Power BI report", a web report → "Custom web report", an n8n flow → "n8n automation", an n8n flow
 * built around a data chat and the AI agent → "AI agent & chat with data".
 */
function topicFor(s: LocalizedShowcase): Topic {
  switch (itemKind(s)) {
    case "powerbi":
      return "powerbi";
    case "web-report":
      return "custom-report";
    case "automation":
      return s.platform === "automation" && s.chat ? "ai-agent" : "automation";
    case "agent":
      return "ai-agent";
  }
}

export function contactShowcases(): ContactShowcaseMap {
  return Object.fromEntries(
    showcases.map((raw) => {
      const s = localize(raw, "en");
      return [s.slug, { title: s.title, topic: topicFor(s) }];
    }),
  );
}
