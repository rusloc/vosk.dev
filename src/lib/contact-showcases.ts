import type { ContactShowcaseMap, Topic } from "./contact";
import { itemKind } from "./showcase-view";
import { localize, showcases, type LocalizedShowcase } from "./work";

/**
 * Showcase slug → the title and topic the contact form shows for `/contact?from={slug}` (spec §3 "Prefill from case
 * studies"), generated from `lib/work.ts`, so a new or renamed case study needs no edit here. Only the showcases live
 * on the site are in it. Server-only in effect, like `work.ts`: the page passes the map to the form as a prop.
 *
 * The topic follows the item's kind (`contact.json` `prefill.topicByKind`): a report (Power BI or web) → "Power BI /
 * Fabric report", an n8n flow → "n8n automation", an n8n flow built around a data chat → "AI chat on my data". The AI
 * agent kind is not in the bundle's map, so nothing is preselected for it.
 */
function topicFor(s: LocalizedShowcase): Topic | undefined {
  const kind = itemKind(s);
  if (kind === "powerbi" || kind === "web-report") return "powerbi";
  if (kind === "automation")
    return s.platform === "automation" && s.chat ? "ai-chat" : "automation";
  return undefined;
}

export function contactShowcases(): ContactShowcaseMap {
  return Object.fromEntries(
    showcases.map((raw) => {
      const s = localize(raw, "en");
      const topic = topicFor(s);
      return [s.slug, topic ? { title: s.title, topic } : { title: s.title }];
    }),
  );
}
