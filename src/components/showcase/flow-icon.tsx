import {
  RiBarChartBoxLine,
  RiDownload2Line,
  RiEditLine,
  RiMailSendLine,
  RiReplyLine,
} from "@remixicon/react";
import type { TestFlowIcon } from "@/lib/work";

const ICONS = {
  download: RiDownload2Line,
  edit: RiEditLine,
  mail: RiMailSendLine,
  reply: RiReplyLine,
  report: RiBarChartBoxLine,
} satisfies Record<TestFlowIcon, unknown>;

/** A test step's icon (`test.flow` in lib/work.ts). Drawn on the server; decorative, the button carries the name. */
export function FlowIcon({
  name,
  size = 18,
}: {
  name: TestFlowIcon;
  size?: number;
}) {
  const Icon = ICONS[name];
  return <Icon size={size} aria-hidden="true" />;
}
