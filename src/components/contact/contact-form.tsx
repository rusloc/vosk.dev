"use client";

import Link from "next/link";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import { submitContactForm } from "@/app/[locale]/contact/actions";
import { trackEvent, trackLead } from "@/components/analytics";
import cta from "@/components/cta-button.module.css";
import {
  contact,
  isBareTemplate,
  messageForName,
  messageForTopic,
  prefillMessage,
  topicNeedsText,
  withReplyTime,
  type ContactShowcaseMap,
  type Topic,
} from "@/lib/contact";
import {
  FROM_PARAM,
  SOURCE_FIELDS,
  contactFrom,
  readLandingSource,
} from "@/lib/lead-source";
import {
  contactFieldErrors,
  contactSchema,
  payloadFromFormData,
  type ContactErrorField,
  type ContactState,
} from "@/lib/schema";
import s from "./contact.module.css";

/**
 * The contact form (owner's redesign, 12-02; spec `.log/report/page - contact/SPEC.md` §3–4): what you need, name,
 * email, message, budget, Send. On /contact and in the nav's "Message" pop-up.
 *
 * Works without JS: `action` is the Server Action, so a plain POST runs it and the page comes back with the result
 * (sent, or the form filled in again with its errors). With JS it checks the fields on blur and on submit with the
 * schema the server uses (`contactSchema`), sends in place, and swaps the form for the sent view.
 *
 * `?from={slug}` (a "Contact now" on a case study) shows the chip "About: {title}", preselects the topic and starts the
 * message, when the slug is a showcase in `showcases` (built from `lib/work.ts` by the page). Any valid slug still goes
 * to the owner's email as `from`; the raw query text is never shown.
 *
 * A topic pill puts its message in the body (owner, 12-02, rounds 4 and 5) while the body is empty or still a template;
 * the visitor's own text is kept (`messageForTopic`). Every template but "Other" is a whole message, so a pill and an
 * email are enough to send. "Other" opens a sentence: picked by pointer, it puts the caret after it (not when the
 * keyboard's arrows move through the pills, which would pull focus out of the group).
 *
 * The visitor's name goes into the auto text when the Name field is not blank (owner, 12-02, round 6): typing or
 * clearing it re-renders a body nobody touched (`messageForName`); once the body is edited, the name leaves it alone.
 */

const IDLE: ContactState = { status: "idle" };
const ERROR_FIELDS: readonly ContactErrorField[] = ["name", "email", "message"];

/** The page's `?from=` slug, read after hydration (the page is static); `null` on the server and when absent. */
function subscribeLocation(cb: () => void) {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
}
const readFrom = () => contactFrom(window.location.search);
const noFrom = () => null;

type Props = {
  /** Showcase slug → title and topic, for the `?from=` chip; empty in the pop-up. */
  showcases?: ContactShowcaseMap;
  /** On /contact (not the pop-up): sends `contact_view`. */
  page?: boolean;
  /** When the page was rendered (ms): the no-JS fill-time check. */
  startedAt?: number;
};

export function ContactForm(props: Props) {
  // "Send another message" starts a new round: a fresh form and a fresh action state.
  const [round, setRound] = useState(0);
  return (
    <FormRound key={round} {...props} onReset={() => setRound((n) => n + 1)} />
  );
}

function FormRound({
  showcases = {},
  page = false,
  startedAt,
  onReset,
}: Props & { onReset: () => void }) {
  const [state, formAction, pending] = useActionState(submitContactForm, IDLE);
  const rawFrom = useSyncExternalStore(subscribeLocation, readFrom, noFrom);
  const [chipOff, setChipOff] = useState(false);
  const from = chipOff ? null : rawFrom;
  const item = from ? showcases[from] : undefined;
  // Errors found in the browser; `null` = checked and fine (it hides a server error for that field).
  const [checked, setChecked] = useState<
    Partial<Record<ContactErrorField, string | null>>
  >({});

  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const openedAt = useRef(0);
  // When a pill was last pressed by mouse or touch: only a pick right after it moves focus into the message ("Other").
  const pointerPick = useRef(0);
  const params = useRef<Record<string, string>>({});
  // The Name field's value the body's auto text was last rendered with.
  const lastName = useRef("");

  const values = state.status === "error" ? state.values : {};
  const serverFields = state.status === "error" ? (state.fields ?? {}) : {};
  const errorOf = (f: ContactErrorField): string | undefined =>
    f in checked ? (checked[f] ?? undefined) : serverFields[f];

  useEffect(() => {
    openedAt.current = Date.now();
    if (page)
      trackEvent("contact_view", {
        from: contactFrom(window.location.search) ?? "none",
      });
  }, [page]);

  // The case study's prefill: the topic, and the message's first words with the caret after them.
  useEffect(() => {
    const form = formRef.current;
    if (!item || !form) return;
    const message = form.elements.namedItem("message");
    if (message instanceof HTMLTextAreaElement && message.value === "") {
      message.value = prefillMessage(item.title, nameValue(form));
      message.setSelectionRange(message.value.length, message.value.length);
    }
    const topic = form.elements.namedItem("topic");
    if (item.topic && topic instanceof RadioNodeList && topic.value === "")
      topic.value = item.topic;
  }, [item]);

  useEffect(() => {
    if (state.status === "success") {
      trackEvent("contact_sent", params.current);
      trackLead();
      headingRef.current?.focus();
    } else if (state.status === "error") {
      trackEvent("contact_error", { type: state.error });
      if (state.error === "validation" && formRef.current)
        focusFirst(formRef.current, state.fields ?? {});
    }
  }, [state]);

  function pickTopic(topic: Topic) {
    trackEvent("contact_topic", { topic });
    const byPointer = Date.now() - pointerPick.current < 1000;
    const form = formRef.current;
    const message = form?.elements.namedItem("message");
    if (!form || !(message instanceof HTMLTextAreaElement)) return;
    const next = messageForTopic(message.value, topic, nameValue(form));
    if (next !== null) {
      message.value = next;
      // A whole message clears a "write something" error; the bare "Other" opening waits for the visitor's words.
      if (errorOf("message") && !isBareTemplate(next)) check("message", next);
    }
    if (byPointer && topicNeedsText(topic)) {
      message.focus();
      message.setSelectionRange(message.value.length, message.value.length);
    }
  }

  function renameMessage(name: string) {
    const message = formRef.current?.elements.namedItem("message");
    const prev = lastName.current;
    lastName.current = name;
    if (!(message instanceof HTMLTextAreaElement)) return;
    const next = messageForName(message.value, prev, name, item?.title);
    if (next !== null) message.value = next;
  }

  function check(f: ContactErrorField, value: string) {
    const r = contactSchema.shape[f].safeParse(
      value === "" ? undefined : value,
    );
    setChecked((c) => ({
      ...c,
      [f]: r.success ? null : (r.error.issues[0]?.message ?? null),
    }));
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    if (pending) {
      e.preventDefault();
      return;
    }
    const form = e.currentTarget;
    // The honeypot is the server's business: a browser that autofills it must not block a person here.
    const payload = { ...payloadFromFormData(new FormData(form)) };
    delete payload.website;
    const parsed = contactSchema.safeParse(payload);
    if (!parsed.success) {
      e.preventDefault();
      const errors = contactFieldErrors(parsed.error);
      setChecked({
        name: errors.name ?? null,
        email: errors.email ?? null,
        message: errors.message ?? null,
      });
      focusFirst(form, errors);
      trackEvent("contact_error", { type: "validation" });
      return;
    }
    // Valid: the server's verdict shows next. React builds the FormData after this handler, so the fields set here go.
    setChecked({});
    setField(form, "elapsed", String(Date.now() - openedAt.current));
    for (const [key, value] of readLandingSource())
      if (key !== FROM_PARAM) setField(form, key, value);
    const d = parsed.data;
    params.current = {
      topic: d.topic ?? "none",
      budget: d.budget ?? "none",
      from: d.from ?? "none",
      has_name: d.name ? "yes" : "no",
    };
    trackEvent("contact_submit", params.current);
  }

  if (state.status === "success") {
    return (
      <div role="status" className={s.sent}>
        <span aria-hidden="true" className={s.check}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
          >
            <path d="M5 12l5 5 9-10" />
          </svg>
        </span>
        <h2 ref={headingRef} tabIndex={-1} className={s.sentTitle}>
          {contact.sent.title}
        </h2>
        <p className={s.sentBody}>
          <SentBody email={state.email} />
        </p>
        <div className={s.sentLinks}>
          <Link href={contact.sent.primaryLink.href} className={s.sentPrimary}>
            {contact.sent.primaryLink.label}
          </Link>
          {/* A link without JS (a fresh page), a reset with it. */}
          <Link
            href="/contact"
            className={s.reset}
            onClick={(e) => {
              e.preventDefault();
              onReset();
            }}
          >
            {contact.sent.resetLabel}
          </Link>
        </div>
      </div>
    );
  }

  const banner =
    state.status === "error" && state.error !== "validation"
      ? state.message
      : undefined;
  const [chipBefore, chipAfter] = contact.prefill.chip.split("{title}");
  const l = contact.labels;

  return (
    <form
      ref={formRef}
      action={formAction}
      onSubmit={onSubmit}
      noValidate
      className={s.form}
    >
      {item && (
        <div className={s.chip}>
          <span>
            {chipBefore}
            <b>{item.title}</b>
            {chipAfter}
          </span>
          <button
            type="button"
            aria-label={l.removeChip}
            className={s.chipClose}
            onClick={() => {
              setChipOff(true);
              // The topic group, not the form's first input: that is React's hidden action field.
              formRef.current
                ?.querySelector<HTMLInputElement>('input[name="topic"]')
                ?.focus();
            }}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      )}

      <fieldset className={s.topics}>
        <legend className={s.legend}>{l.topic}</legend>
        <div className={s.pills}>
          {contact.topics.map((t) => (
            <label
              key={t.value}
              className={s.pill}
              onPointerDown={() => {
                pointerPick.current = Date.now();
              }}
            >
              <input
                type="radio"
                name="topic"
                value={t.value}
                defaultChecked={values.topic === t.value}
                className={s.pillInput}
                onChange={() => pickTopic(t.value)}
              />
              <span className={s.pillFace}>{t.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={s.pair}>
        <Field
          id="ct-name"
          label={l.name}
          optional={l.optional}
          error={errorOf("name")}
        >
          <input
            id="ct-name"
            name="name"
            type="text"
            autoComplete="name"
            maxLength={100}
            placeholder={contact.placeholders.name}
            defaultValue={values.name}
            className={s.input}
            {...invalid("ct-name", errorOf("name"))}
            onBlur={(e) => check("name", e.currentTarget.value)}
            onChange={(e) => renameMessage(e.currentTarget.value)}
          />
        </Field>
        <Field id="ct-email" label={l.email} error={errorOf("email")}>
          <input
            id="ct-email"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder={contact.placeholders.email}
            defaultValue={values.email}
            className={s.input}
            {...invalid("ct-email", errorOf("email"))}
            onBlur={(e) => {
              if (e.currentTarget.value.trim() || errorOf("email"))
                check("email", e.currentTarget.value);
            }}
            onChange={(e) => {
              if (errorOf("email")) check("email", e.currentTarget.value);
            }}
          />
        </Field>
      </div>

      <Field id="ct-msg" label={l.message} error={errorOf("message")}>
        <textarea
          id="ct-msg"
          name="message"
          required
          rows={4}
          placeholder={contact.placeholders.message}
          defaultValue={values.message}
          className={`${s.input} ${s.textarea}`}
          {...invalid("ct-msg", errorOf("message"))}
          onBlur={(e) => {
            const v = e.currentTarget.value;
            // The bare "Other" opening is flagged on submit, not as the visitor moves on to the email.
            if ((v.trim() && !isBareTemplate(v)) || errorOf("message"))
              check("message", v);
          }}
          onChange={(e) => {
            if (errorOf("message")) check("message", e.currentTarget.value);
          }}
        />
      </Field>

      {/* Announced when it appears (spec §7); empty otherwise. */}
      <div aria-live="polite" className={s.bannerSlot}>
        {banner && <p className={s.banner}>{banner}</p>}
      </div>

      <div className={s.submitRow}>
        <Field
          id="ct-budget"
          label={l.budget}
          optional={l.optional}
          className={s.budget}
        >
          <select
            id="ct-budget"
            name="budget"
            defaultValue={values.budget || "not-sure"}
            className={`${s.input} ${s.select}`}
          >
            {contact.budgets.map((b) => (
              <option key={b.value} value={b.value}>
                {b.label}
              </option>
            ))}
          </select>
        </Field>
        <button
          type="submit"
          disabled={pending}
          className={`${cta.cta} ${cta.flare} ${s.send}`}
        >
          {pending ? (
            <>
              <span aria-hidden="true" className={s.spinner} />
              {l.sending}
            </>
          ) : (
            <>
              {l.submit}
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                aria-hidden="true"
              >
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </>
          )}
        </button>
      </div>
      <p className={s.note}>
        {contact.privacyNote} <Link href="/privacy">{l.privacy}</Link>
      </p>

      {/* Off-screen, not display:none: bots that skip hidden fields still see it. */}
      <div className={s.honeypot} aria-hidden="true">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <input type="hidden" name={FROM_PARAM} value={from ?? ""} />
      {startedAt !== undefined && (
        <input type="hidden" name="startedAt" value={startedAt} />
      )}
      {/* Set on submit: how long the form was open, and the tab's landing source (R-07). */}
      <input type="hidden" name="elapsed" />
      {SOURCE_INPUTS.map((name) => (
        <input key={name} type="hidden" name={name} />
      ))}
    </form>
  );
}

/** The landing source's fields (R-07); `from` has its own input. */
const SOURCE_INPUTS = SOURCE_FIELDS.filter((f) => f !== FROM_PARAM);

function nameValue(form: HTMLFormElement): string {
  const el = form.elements.namedItem("name");
  return el instanceof HTMLInputElement ? el.value : "";
}

function setField(form: HTMLFormElement, name: string, value: string) {
  const el = form.elements.namedItem(name);
  if (el instanceof HTMLInputElement) el.value = value;
}

/** Focus moves to the first field with an error, in the form's order. */
function focusFirst(
  form: HTMLFormElement,
  errors: Partial<Record<ContactErrorField, string>>,
) {
  const first = ERROR_FIELDS.find((f) => errors[f]);
  const el = first ? form.elements.namedItem(first) : null;
  if (el instanceof HTMLElement) el.focus();
}

function invalid(id: string, error: string | undefined) {
  return error
    ? { "aria-invalid": true as const, "aria-describedby": `${id}-err` }
    : {};
}

function Field({
  id,
  label,
  optional,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  optional?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${s.field} ${className ?? ""}`}>
      <label htmlFor={id} className={s.label}>
        {label}
        {optional && <span className={s.optional}> {optional}</span>}
      </label>
      {children}
      {error && (
        <span id={`${id}-err`} className={s.error}>
          {error}
        </span>
      )}
    </div>
  );
}

/** "I'll reply to **{email}** within {replyTime}. …", the address in bold. */
function SentBody({ email }: { email: string }) {
  const [before, after] = withReplyTime(contact.sent.body).split("{email}");
  return (
    <>
      {before}
      <b>{email}</b>
      {after}
    </>
  );
}
