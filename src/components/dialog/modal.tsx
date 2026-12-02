"use client";

/**
 * The site's one pop-up (owner, 12-02): a native `<dialog>` opened with `showModal()`, synced with the URL hash.
 *
 * API (keep it stable: the showcase pages and /about use it):
 *
 *   <Modal id="case-study" title="Case study: …" maxWidth={820} tone="warm"
 *          headerExtra={<Tabs/>} footer={<Cta/>}>              ← server-rendered body, hidden until open
 *     …
 *   </Modal>
 *   <ModalTrigger target="case-study" className=… {...ga(…)}>Read the full case study</ModalTrigger>
 *   openModal("chat", triggerElement)                          ← from client code (switches dialogs)
 *   <WhenOpened>{iframe}</WhenOpened>                          ← mounts its children on the first open, keeps them
 *   useModalState()                                            ← { open, opened } inside a Modal
 *
 * Behaviour: opening pushes `#id` (Back closes; a link with `#id` opens it on load; `alsoOpenOn` adds other hashes or
 * query keys, e.g. a shared report link). Focus moves to the close button and returns to the trigger. ✕, Esc, a click
 * on the overlay, Back and a "Contact now" that opens the live chat all close it. One dialog at a time: opening another
 * replaces it (and its history entry). The page behind is inert (native) and does not scroll. Full screen under
 * 640 px, header and footer stay put while the body scrolls. Fade only, none under reduced motion.
 *
 * Escape inside an inner pop-up (a report's filter flyout or its Ask AI panel, any `[role="dialog"]` inside the body)
 * closes that one only, as `use-modal.ts` does for the older popups.
 */

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { CloseIcon } from "@/components/close-icon";
import styles from "./modal.module.css";

type Controller = { show: () => void; hide: () => void };

const registry = new Map<string, Controller>();
/** The open dialog: its id, whether opening it pushed a history entry, and the element focus returns to. */
let active: { id: string; pushed: boolean; trigger: Element | null } | null =
  null;

const pageUrl = () => `${window.location.pathname}${window.location.search}`;

/** Open dialog `id` (closing any other). `trigger` gets focus back when it closes. */
export function openModal(id: string, trigger?: Element | null): void {
  const next = registry.get(id);
  if (!next || active?.id === id) return;
  let pushed = false;
  let back = trigger ?? document.activeElement;
  const prev = active;
  if (prev) {
    // a switch (the workflow's "Try the chat →"): the new dialog takes over the entry and the trigger
    active = null;
    registry.get(prev.id)?.hide();
    pushed = prev.pushed;
    back = prev.trigger ?? back;
  }
  const url = `${pageUrl()}#${id}`;
  if (prev) window.history.replaceState(window.history.state, "", url);
  else if (window.location.hash !== `#${id}`) {
    window.history.pushState(window.history.state, "", url);
    pushed = true;
  }
  active = { id, pushed, trigger: back };
  next.show();
}

type State = { open: boolean; opened: boolean };
const ModalState = createContext<State>({ open: false, opened: false });

/** Inside a Modal: whether it is open now, and whether it has ever been. */
export function useModalState(): State {
  return useContext(ModalState);
}

/** Mounts its children on the dialog's first open and keeps them mounted (an iframe reopens instantly). */
export function WhenOpened({ children }: { children: ReactNode }) {
  return useModalState().opened ? <>{children}</> : null;
}

/** A button that opens dialog `target`. */
export function ModalTrigger({
  target,
  onClick,
  ...props
}: { target: string } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-controls={target}
      {...props}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) openModal(target, e.currentTarget);
      }}
    />
  );
}

export function Modal({
  id,
  title,
  headerExtra,
  footer,
  children,
  maxWidth = 820,
  tone = "white",
  closeLabel = "Close",
  alsoOpenOn,
  bodyClassName,
}: {
  /** The hash (`#id`), the element id and the registry key. */
  id: string;
  /** The dialog's name, shown at the left of the header (a `<p>`, so it never competes with the page's H2s). */
  title: ReactNode;
  /** Controls between the title and the close button (tabs, "Open in n8n"). */
  headerExtra?: ReactNode;
  /** The sticky footer: every showcase dialog carries a Contact now there. */
  footer?: ReactNode;
  children: ReactNode;
  maxWidth?: number;
  /** "white" (report, workflow, chat) or "warm" (the case study: cream body, warm footer). */
  tone?: "white" | "warm";
  closeLabel?: string;
  /** Other ways a URL opens it on arrival: hashes (`#campaigns`) or query keys (a shared report link). */
  alsoOpenOn?: { hashes?: readonly string[]; query?: readonly string[] };
  bodyClassName?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<State>({ open: false, opened: false });
  const titleId = `${useId()}-title`;
  // Set while a close is the switch to another dialog or the Back button: no history step, no focus return.
  const quiet = useRef(false);

  // register, and open on arrival when the URL asks for it (keyed by value: a new object each render is the same ask)
  const arrival = JSON.stringify(alsoOpenOn ?? {});
  useEffect(() => {
    const also = JSON.parse(arrival) as NonNullable<typeof alsoOpenOn>;
    const dialog = ref.current;
    if (!dialog) return;
    const show = () => {
      if (!dialog.open) dialog.showModal();
      setState({ open: true, opened: true });
      document.documentElement.style.overflow = "hidden";
      closeButton.current?.focus();
    };
    const hide = () => {
      quiet.current = true;
      if (dialog.open) dialog.close();
      setState((s) => ({ ...s, open: false }));
    };
    registry.set(id, { show, hide });

    const query = new URLSearchParams(window.location.search);
    const hash = window.location.hash;
    if (
      hash === `#${id}` ||
      also.hashes?.includes(hash) ||
      also.query?.some((key) => query.has(key))
    ) {
      // deferred a tick: the page hydrates closed (it is static); `pushed` false, the arrival URL is the entry
      const t = setTimeout(() => {
        if (active) return;
        active = { id, pushed: false, trigger: null };
        show();
      }, 0);
      return () => {
        clearTimeout(t);
        registry.delete(id);
      };
    }
    return () => {
      registry.delete(id);
    };
  }, [id, arrival]);

  // Back / forward: the hash decides
  useEffect(() => {
    const onPop = () => {
      const dialog = ref.current;
      if (!dialog) return;
      const here = window.location.hash === `#${id}`;
      if (dialog.open && !here && active?.id === id) {
        active = null;
        quiet.current = true;
        dialog.close();
      } else if (!dialog.open && here) {
        // after this event's other listeners, so a dialog the same step closes is gone first
        setTimeout(() => {
          if (active || dialog.open || window.location.hash !== `#${id}`)
            return;
          active = { id, pushed: false, trigger: null };
          registry.get(id)?.show();
        }, 0);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [id]);

  // Escape. The native close is always blocked (keydown default prevented), so the decision is ours and needs no
  // user activation. It is made last: a capture listener on window adds a one-shot listener at the end of the bubble
  // phase, after the page's own handlers (document) and an inner pop-up's (`use-modal.ts`, on window) have run.
  useEffect(() => {
    if (!state.open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const inner =
        e.target instanceof Element && e.target.closest('[role="dialog"]');
      const forInner = !!inner && !!ref.current?.contains(inner);
      window.addEventListener(
        "keydown",
        (last) => {
          // a handler that stopped propagation leaves this for the next key: leave that key alone
          if (last !== e) return;
          // an inner pop-up closes itself; a handler that prevented the default has dealt with the key
          const mine = !forInner && !last.defaultPrevented;
          last.preventDefault();
          if (mine) ref.current?.close();
        },
        { once: true },
      );
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [state.open]);

  /** Every close lands here (✕, Esc, overlay, Back, a switch, a Contact now that opens the live chat). */
  function onClose() {
    setState((s) => ({ ...s, open: false }));
    if (!active || active.id !== id) {
      // closed by a switch or by Back: nothing more to undo here
      quiet.current = false;
      if (!active) document.documentElement.style.overflow = "";
      return;
    }
    const was = active;
    active = null;
    document.documentElement.style.overflow = "";
    if (quiet.current) {
      quiet.current = false;
      return;
    }
    if (was.pushed) window.history.back();
    else if (window.location.hash === `#${id}`)
      window.history.replaceState(window.history.state, "", pageUrl());
    // back to the trigger, unless something else took focus meanwhile (the live chat panel)
    const focused = document.activeElement;
    if (
      was.trigger instanceof HTMLElement &&
      (!focused || focused === document.body || ref.current?.contains(focused))
    )
      was.trigger.focus();
  }

  return (
    <dialog
      ref={ref}
      id={id}
      aria-labelledby={titleId}
      className={`${styles.dialog} ${tone === "warm" ? styles.warm : ""}`}
      style={{ "--modal-max": `${maxWidth}px` } as CSSProperties}
      onClose={onClose}
      onCancel={(e) => {
        // other close requests (a phone's back gesture); Escape is handled above
        e.preventDefault();
        ref.current?.close();
      }}
      onClick={(e) => {
        // a click on the backdrop lands on the dialog itself, outside its box
        const dialog = ref.current;
        if (!dialog || e.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        const inside =
          e.clientX >= r.left &&
          e.clientX <= r.right &&
          e.clientY >= r.top &&
          e.clientY <= r.bottom;
        if (!inside) dialog.close();
      }}
    >
      <ModalState.Provider value={state}>
        <div className={styles.header}>
          <p id={titleId} className={styles.title}>
            {title}
          </p>
          {headerExtra}
          <button
            ref={closeButton}
            type="button"
            aria-label={closeLabel}
            className={styles.close}
            onClick={() => ref.current?.close()}
          >
            <CloseIcon className="h-[18px] w-[18px]" />
          </button>
        </div>
        <div className={`${styles.body} ${bodyClassName ?? ""}`}>
          {children}
        </div>
        {footer && <div className={styles.footer}>{footer}</div>}
      </ModalState.Provider>
    </dialog>
  );
}
