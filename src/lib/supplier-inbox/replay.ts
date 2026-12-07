import "server-only";
import recorded from "../../../data/supplier-inbox/replay.json";
import { replaySchema, type Replay } from "./schema";

/**
 * The server seam of the Supplier Inbox Copilot replay (owner, 2026-12-01: the public page is replay-only; 12-04: it
 * stays so). `data/supplier-inbox/replay.json` is written by `foundry/supplier-inbox/tools/export_replay.py` from the
 * recorded Foundry runs and validated here, so a bad export fails the build and the tests, not the page.
 */
export function parseSupplierInboxReplay(): Replay {
  return replaySchema.parse(recorded);
}

/** What the page gets: proof that the file is valid, not the file. */
export type ReplayStamp = { exportedAt: string; emails: number };

/**
 * The showcase page awaits this, which validates the replay at build. It returns a stamp only: the replay itself
 * (~100 kB) would otherwise ride in every page view's RSC payload for a pop-up most visitors never open. The pop-up's
 * lazy chunk carries the data instead (`replay-data.ts`, components/supplier-inbox/replay-lazy.tsx).
 */
export async function getSupplierInboxReplay(): Promise<ReplayStamp> {
  const replay = parseSupplierInboxReplay();
  return { exportedAt: replay.exportedAt, emails: replay.emails.length };
}
