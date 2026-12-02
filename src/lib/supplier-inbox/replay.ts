import "server-only";
import fixture from "../../../data/supplier-inbox/replay.json";
import { replaySchema, type Replay } from "./schema";

/**
 * The one seam between the Supplier Inbox Copilot popup and its data (owner, 2026-12-01: the public page is
 * replay-only). Today: the answer-key fixture built by scripts/supplier-inbox-fixture.ts (source "golden"). Later, with
 * no change to the UI: the recorded Foundry runs, then the `supplier_inbox_demo` reader (source "recorded"). Validated
 * on load, so a bad fixture fails the build, not the page. Server-only: the page reads it and hands the popup plain
 * props.
 */
export async function getSupplierInboxReplay(): Promise<Replay> {
  return replaySchema.parse(fixture);
}
