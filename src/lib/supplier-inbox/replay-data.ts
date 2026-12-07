import recorded from "../../../data/supplier-inbox/replay.json";
import type { Replay } from "./schema";

/**
 * The recorded replay for the pop-up's lazy chunk (client-safe: the file is public demo data, with nothing of the
 * Azure account in it; `replay.test.ts` scans for that). Imported only through a dynamic `import()`, so it downloads
 * when the pop-up opens. The cast is the one place the JSON's inferred type (plain strings) meets the schema's
 * (enums): `replay.ts` parses this same file with `replaySchema` at build and in the tests, so a mismatch never ships.
 */
export const replayData = recorded as unknown as Replay;
