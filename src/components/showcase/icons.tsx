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

export const ArrowLeft = () => (
  <Svg>
    <path d="M19 12H5M11 6l-6 6 6 6" />
  </Svg>
);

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

export const External = () => (
  <Svg>
    <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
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
