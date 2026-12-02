import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getSupplierInboxReplay } from "./replay";

describe("the supplier inbox replay fixture", () => {
  it("validates, and says it is the answer key until recorded runs replace it", async () => {
    const replay = await getSupplierInboxReplay();
    expect(replay.samples).toHaveLength(8);
    expect(replay.questions).toHaveLength(6);
    // placeholder numbers are never published (SPEC § Scoreboard file)
    if (replay.source === "golden") expect(replay.scoreboard).toBeNull();
  });

  it("every PDF it links to is served from public/", async () => {
    const replay = await getSupplierInboxReplay();
    const hrefs = [
      ...replay.samples.flatMap((s) => [
        ...s.documents.map((d) => d.href),
        ...s.case.flags.flatMap((f) => f.evidence.map((e) => e.href)),
      ]),
      ...replay.questions.flatMap((q) => q.citations.map((c) => c.href)),
    ].filter((h): h is string => h !== null);
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of new Set(hrefs))
      expect(existsSync(join("public", href)), href).toBe(true);
  });

  it("carries the six planted findings on their samples", async () => {
    const replay = await getSupplierInboxReplay();
    const flagged = Object.fromEntries(
      replay.samples.map((s) => [s.emailId, s.case.flags.map((f) => f.type)]),
    );
    expect(flagged).toMatchObject({
      "em-008": [],
      "em-011": [],
      "em-013": ["price_increase"],
      "em-014": ["price_mismatch"],
      "em-015": ["renewal_deadline"],
      "em-016": ["delivery_delay"],
      "em-017": ["duplicate_invoice"],
      "em-019": ["bank_detail_change"],
    });
    const scam = replay.samples.find((s) => s.emailId === "em-019")!;
    expect(scam.triage.riskFlags).toContain("embedded_instruction");
    expect(scam.case.needsReview).toBe(true);
  });
});
