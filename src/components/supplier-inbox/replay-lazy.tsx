"use client";

import dynamic from "next/dynamic";
import { SUPPLIER_INBOX_VIDEO_URL } from "@/lib/supplier-inbox/config";
import type { ReplayStamp } from "@/lib/supplier-inbox/replay";

/**
 * The split point for the Supplier Inbox Copilot replay, as <JsReportLazy> is for the reports: the pop-up's code and
 * the recorded replay itself download together, and only when "Agent run" opens. The page passes the stamp that
 * lib/supplier-inbox/replay.ts returns after validating the file at build; the data is not a prop, so it stays out of
 * the page's own payload.
 */
export const SupplierInboxReplayLazy = dynamic<{ replay: ReplayStamp }>(
  async () => {
    const [{ ReplayApp }, { replayData }] = await Promise.all([
      import("./replay-app"),
      import("@/lib/supplier-inbox/replay-data"),
    ]);
    return function SupplierInboxReplay() {
      return (
        <ReplayApp replay={replayData} videoUrl={SUPPLIER_INBOX_VIDEO_URL} />
      );
    };
  },
);
