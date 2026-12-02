import type { ItemKind } from "@/lib/showcase-view";

/** The showcase page's icons (stroke 2, 24-unit box, from the approved mockups). Decorative: `aria-hidden`. */
function Svg({
  size = 16,
  children,
  fill = "none",
  strokeWidth = 2,
}: {
  size?: number;
  children: React.ReactNode;
  fill?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill}
      stroke={fill === "none" ? "currentColor" : "none"}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const ArrowRight = () => (
  <Svg size={18} strokeWidth={2.2}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </Svg>
);

export const Check = () => (
  <Svg size={18} strokeWidth={2.2}>
    <path d="M5 12l5 5 9-10" />
  </Svg>
);

export const Sparkle = () => (
  <Svg>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
  </Svg>
);

export const Play = () => (
  <Svg fill="currentColor">
    <path d="M7 4l13 8-13 8z" />
  </Svg>
);

/** The "See pricing ›" chevron: the same mark as /about's "Let's work together ›" (owner, 12-02, round 5). */
export const Chevron = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <path d="M9 6l6 6-6 6" />
  </svg>
);

/** The #report pop-up's Fullscreen button: four corners out, or in when it exits. */
export const FullscreenIcon = ({ exit = false }: { exit?: boolean }) => (
  <Svg>
    {exit ? (
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
    ) : (
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    )}
  </Svg>
);

/** The kind chip's icon: bars for a report, linked nodes for a workflow, a spark for an agent. */
export function KindIcon({ kind }: { kind: ItemKind }) {
  if (kind === "automation")
    return (
      <Svg size={14}>
        <rect x="3" y="9" width="6" height="6" rx="1.5" />
        <rect x="15" y="9" width="6" height="6" rx="1.5" />
        <path d="M9 12h6" />
      </Svg>
    );
  if (kind === "agent")
    return (
      <Svg size={14}>
        <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      </Svg>
    );
  return (
    <Svg size={14}>
      <rect x="3" y="12" width="4" height="9" />
      <rect x="10" y="7" width="4" height="14" />
      <rect x="17" y="3" width="4" height="18" />
    </Svg>
  );
}
