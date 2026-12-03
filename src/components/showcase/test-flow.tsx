"use client";

/**
 * A demo's test as a line of icons joined by an orange line (owner, 12-03): one button per step the visitor takes; a
 * click opens that step's short description in a small pop-up under the line, one at a time.
 *
 * Driven by the entry's `test.flow` (lib/work.ts). The page, a Server Component, passes each step's icon and content
 * as rendered nodes, so the copy, the sample links and the icons are in the HTML and none of their code ships here.
 *
 * A light pop-up, not the shared Modal: five hash-synced dialogs would each push a history entry and dim the page for
 * two lines of text. This is a disclosure: `aria-expanded` on the button, the panel next in the DOM order after the
 * line; Escape, a click outside or the panel's ✕ closes it, and Escape or ✕ puts focus back on the step's button. It is
 * absolutely placed, so opening it never moves the page (the showcase page must not scroll).
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CloseIcon } from "@/components/close-icon";
import s from "./test-flow.module.css";

export type TestFlowItem = {
  /** One or two words under the icon; the button's accessible name with its number. */
  label: string;
  icon: ReactNode;
  /** The pop-up's body, server-rendered. */
  content: ReactNode;
};

export function TestFlow({
  steps,
  labelledBy,
}: {
  steps: readonly TestFlowItem[];
  /** The id of the visible heading that names the line ("Try it yourself", rendered by the page). */
  labelledBy: string;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();

  // a press anywhere outside closes it; only listened for while one is open
  useEffect(() => {
    if (open === null) return;
    const ctrl = new AbortController();
    document.addEventListener(
      "pointerdown",
      (e) => {
        if (e.target instanceof Node && !root.current?.contains(e.target))
          setOpen(null);
      },
      { signal: ctrl.signal },
    );
    return () => ctrl.abort();
  }, [open]);

  const close = () => {
    if (open === null) return;
    buttons.current[open]?.focus();
    setOpen(null);
  };

  return (
    <div
      ref={root}
      className={s.root}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || open === null) return;
        e.stopPropagation();
        close();
      }}
    >
      <ol className={s.line} aria-labelledby={labelledBy}>
        {steps.map((step, i) => (
          <li key={step.label} className={s.step}>
            <button
              ref={(el) => {
                buttons.current[i] = el;
              }}
              type="button"
              className={s.button}
              aria-expanded={open === i}
              aria-controls={`${id}-${i}`}
              onClick={() => setOpen(open === i ? null : i)}
            >
              <span className={s.icon}>{step.icon}</span>
              <span className={s.name}>
                <span className={s.srOnly}>Step {i + 1}: </span>
                {step.label}
              </span>
            </button>
          </li>
        ))}
      </ol>
      {steps.map((step, i) => (
        <div
          key={step.label}
          id={`${id}-${i}`}
          role="group"
          aria-label={`Step ${i + 1}: ${step.label}`}
          className={s.panel}
          hidden={open !== i}
        >
          <p className={s.panelTitle}>
            <span className={s.num} aria-hidden="true">
              {i + 1}
            </span>
            {step.label}
          </p>
          <div className={s.panelBody}>{step.content}</div>
          <button
            type="button"
            className={s.close}
            aria-label="Close"
            onClick={close}
          >
            <CloseIcon className="h-[14px] w-[14px]" />
          </button>
        </div>
      ))}
    </div>
  );
}
