import { beforeEach, describe, expect, it, vi } from "vitest";
import { contact, fill, topicMessage } from "@/lib/contact";
import { PRICE, formatUsd } from "@/lib/pricing";
import type { ContactState } from "@/lib/schema";
import { siteConfig } from "@/lib/site";

/**
 * Tests for the contact Server Action (the handoff's endpoint contract on the Resend transport).
 *
 * Mocked: `next/headers` (no request context in a unit run), `resend` (no real mail, ever), `@/lib/contact-config` (no
 * env plumbing). Deliberately NOT mocked: `@/lib/schema`, `@/lib/contact` and `@/lib/work`: the Zod rules, the copy and
 * the showcase titles are what these tests exercise.
 *
 * The rate-limit map lives at module scope in `actions.ts`; each test gets a fresh module registry via
 * `vi.resetModules()` + a dynamic `import()`, so tests can reuse IPs and assert exact counts.
 */

const mocks = vi.hoisted(() => {
  const send = vi.fn();
  return {
    send,
    // Must be a `function`, not an arrow: `actions.ts` calls it with `new`.
    resendCtor: vi.fn(function () {
      return { emails: { send } };
    }),
    headers: vi.fn(),
    getContactConfig: vi.fn(),
  };
});

vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("resend", () => ({ Resend: mocks.resendCtor }));
vi.mock("@/lib/contact-config", () => ({
  getContactConfig: mocks.getContactConfig,
}));

const CONFIG = {
  apiKey: "re_test_key",
  to: "owner@example.com",
  from: "VOSK Website <noreply@example.com>",
};

const IDLE: ContactState = { status: "idle" };
const IP = "203.0.113.7";
const VISITOR = "visitor@example.com";
const VALID_MESSAGE = "Hello, I would like a dashboard.";
const SENT: ContactState = { status: "success", email: VISITOR };
const SERVER_ERROR = fill(contact.errors.server, {
  email: siteConfig.contactEmail,
});

type Fields = Record<string, string>;

function formData(fields: Fields): FormData {
  const fd = new FormData();
  fd.set("elapsed", "60000"); // a person who took a minute; a test overrides it
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

function validFields(overrides: Fields = {}): Fields {
  return { email: VISITOR, message: VALID_MESSAGE, ...overrides };
}

/** Fresh module instance → empty rate-limit map. */
async function loadAction() {
  const { submitContactForm } = await import("./actions");
  return submitContactForm;
}

function setIp(value: string | null) {
  mocks.headers.mockResolvedValue(
    new Headers(value === null ? {} : { "x-forwarded-for": value }),
  );
}

/** Load a fresh action and submit once. */
async function submit(fields: Fields = validFields()) {
  const action = await loadAction();
  return action(IDLE, formData(fields));
}

/** The owner's notification (first send) and the visitor's copy (second). */
const ownerMail = () => mocks.send.mock.calls[0]![0];
const visitorMail = () => mocks.send.mock.calls[1]![0];

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  mocks.getContactConfig.mockReturnValue(CONFIG);
  mocks.send.mockResolvedValue({ data: { id: "msg_1" }, error: null });
  setIp(IP);
});

describe("submitContactForm — happy path", () => {
  it("sends the notification and the copy, and reports success with the address", async () => {
    const result = await submit();

    expect(result).toEqual(SENT);
    expect(mocks.resendCtor).toHaveBeenCalledWith(CONFIG.apiKey);
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it("points the notification's replyTo at the visitor and the copy's at the owner", async () => {
    await submit();

    // Getting these backwards silently breaks every reply.
    expect(ownerMail()).toMatchObject({
      from: CONFIG.from,
      to: CONFIG.to,
      replyTo: VISITOR,
    });
    expect(visitorMail()).toMatchObject({
      from: CONFIG.from,
      to: VISITOR,
      replyTo: CONFIG.to,
    });
  });

  it("puts every field, the topic and budget labels and the case study in the owner's email", async () => {
    await submit(
      validFields({
        name: "Anna",
        topic: "fabric",
        budget: "small-medium",
        from: "pnl-suite",
      }),
    );

    const { subject, text, html } = ownerMail();
    const host = new URL(siteConfig.url).host;
    expect(subject).toBe(
      `[${host}] Microsoft Fabric — Anna · re: Management P&L report`,
    );
    for (const line of [
      "Topic:   Microsoft Fabric",
      `Budget:  ${formatUsd(PRICE.small.usd)}–${formatUsd(PRICE.medium.usd)}`,
      `From:    Management P&L report (${siteConfig.url}/work/pnl-suite)`,
      "Name:    Anna",
      `Email:   ${VISITOR}`,
      VALID_MESSAGE,
    ])
      expect(text).toContain(line);
    expect(html).toContain("Management P&amp;L report");
  });

  it("falls back to 'New enquiry' and the email when there is no topic and no name", async () => {
    await submit();

    const host = new URL(siteConfig.url).host;
    expect(ownerMail().subject).toBe(`[${host}] New enquiry — ${VISITOR}`);
    expect(ownerMail().text).toContain("Topic:   —");
    expect(ownerMail().text).toContain("From:    —");
  });

  it("never repeats the visitor's message or name in the copy", async () => {
    await submit(validFields({ name: "Visit spam.example now" }));

    const { subject, text, html } = visitorMail();
    expect(subject).toBe(`Got your message — ${siteConfig.author.name}`);
    expect(text + html).not.toContain(VALID_MESSAGE);
    expect(text + html).not.toContain("spam.example");
  });

  it("cleans the message: control characters out, at most three line breaks in a row", async () => {
    await submit(
      validFields({ message: "Line one\u0007\r\n\r\n\r\n\r\n\r\nLine two  " }),
    );

    expect(ownerMail().text).toContain("Line one\n\n\nLine two\n");
  });
});

/** R-07: the source travels with the form and shows in the owner's email only. */
describe("submitContactForm — lead source", () => {
  const AD_CLICK = {
    landing_path: "/services/power-bi-consulting",
    utm_source: "google",
    utm_medium: "cpc",
    utm_campaign: "uae-test",
    utm_term: "power bi consultant",
    gclid: "Cj0KCQiA-secret-click-id",
  };

  it("shows landing page, source, campaign and keyword in the notification, and no click id", async () => {
    await submit(validFields(AD_CLICK));

    const { html, text } = ownerMail();
    for (const v of [
      "/services/power-bi-consulting",
      "google / cpc",
      "uae-test",
      "power bi consultant",
    ]) {
      expect(text).toContain(v);
      expect(html).toContain(v);
    }
    expect(text).toContain("Google Ads click: yes");
    expect(text + html).not.toContain(AD_CLICK.gclid);
  });

  it("keeps the source out of the visitor's copy", async () => {
    await submit(validFields(AD_CLICK));

    const { html, text } = visitorMail();
    expect(text + html).not.toContain("uae-test");
    expect(text + html).not.toContain("Landing page");
  });

  it("caps long values, drops unknown fields and still sends", async () => {
    const result = await submit(
      validFields({ utm_campaign: "x".repeat(500), utm_evil: "injected" }),
    );

    expect(result.status).toBe("success");
    const { text } = ownerMail();
    expect(text).toContain(`Campaign: ${"x".repeat(200)}\n`);
    expect(text).not.toContain("injected");
  });

  it("names a page that is not a showcase by its slug, and drops a value that is not a slug", async () => {
    await submit(validFields({ from: "about" }));
    expect(ownerMail().text).toContain("From:    about\n");

    vi.clearAllMocks();
    mocks.send.mockResolvedValue({ data: { id: "msg_2" }, error: null });
    const result = await submit(validFields({ from: "<b>x</b>" }));
    expect(result.status).toBe("success");
    expect(ownerMail().text).toContain("From:    —");
    expect(ownerMail().text).not.toContain("<b>");
  });

  it("says 'not recorded' when the form carried no source", async () => {
    await submit();

    expect(ownerMail().text).toContain("Source: not recorded");
  });

  it("escapes a tag that carries markup", async () => {
    await submit(validFields({ utm_term: "<script>alert(1)</script>" }));

    expect(ownerMail().html).not.toContain("<script>");
  });
});

describe("submitContactForm — spam", () => {
  it("reports success without sending anything when the honeypot is filled", async () => {
    const result = await submit(
      validFields({ website: "https://bots.example" }),
    );

    // Indistinguishable from a real success (don't tip off the bot), but no mail leaves.
    expect(result).toEqual(SENT);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("does not treat a whitespace-only honeypot as a bot", async () => {
    const result = await submit(validFields({ website: "   " }));

    expect(result.status).toBe("success");
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it.each(["500", "soon"])(
    "drops a form open too briefly (elapsed %j)",
    async (elapsed) => {
      const result = await submit(validFields({ elapsed }));
      expect(result).toEqual(SENT);
      expect(mocks.send).not.toHaveBeenCalled();
    },
  );

  it("without JS, times the fill from the page's startedAt", async () => {
    const action = await loadAction();
    const noJs = (startedAt: number) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(validFields())) fd.set(k, v);
      fd.set("startedAt", String(startedAt));
      return fd;
    };

    await action(IDLE, noJs(Date.now() - 1000));
    expect(mocks.send).not.toHaveBeenCalled();

    const result = await action(IDLE, noJs(Date.now() - 60_000));
    expect(result).toEqual(SENT);
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it("drops a post with no timing at all", async () => {
    const action = await loadAction();
    const fd = new FormData();
    for (const [k, v] of Object.entries(validFields())) fd.set(k, v);

    expect(await action(IDLE, fd)).toEqual(SENT);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("skips validation entirely when the honeypot trips", async () => {
    const result = await submit({ email: "not-an-email", website: "bot" });

    expect(result.status).toBe("success");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("drops a message with more than 5 links, and sends one with 5", async () => {
    const links = (n: number) =>
      Array.from({ length: n }, (_, i) => `https://x${i}.example`).join(" ");

    expect(await submit(validFields({ message: links(6) }))).toEqual(SENT);
    expect(mocks.send).not.toHaveBeenCalled();

    await submit(validFields({ message: links(5) }));
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });
});

describe("submitContactForm — validation", () => {
  it.each([
    {
      name: "malformed email",
      fields: validFields({ email: "not-an-email" }),
      field: "email" as const,
      expected: contact.errors.email,
    },
    {
      name: "email with a line break",
      fields: validFields({ email: "a@example.com\r\nBcc: x@example.com" }),
      field: "email" as const,
      expected: contact.errors.email,
    },
    {
      name: "name with a line break",
      fields: validFields({ name: "Anna\nBcc: x@example.com" }),
      field: "name" as const,
      expected: contact.errors.name,
    },
    {
      name: "message under 10 characters",
      fields: validFields({ message: "too short" }),
      field: "message" as const,
      expected: contact.errors.message,
    },
    {
      name: "message over 5000 characters",
      fields: validFields({ message: "a".repeat(5001) }),
      field: "message" as const,
      expected: contact.errors.messageTooLong,
    },
    {
      // Trimmed before .min(10), so whitespace never counts as length.
      name: "message of nothing but whitespace",
      fields: validFields({ message: " ".repeat(40) }),
      field: "message" as const,
      expected: contact.errors.message,
    },
    {
      name: "submission with no message field at all",
      fields: { email: VISITOR },
      field: "message" as const,
      expected: contact.errors.message,
    },
  ])("rejects a $name", async ({ fields, field, expected }) => {
    const result = await submit(fields);

    expect(result.status).toBe("error");
    if (result.status !== "error") return;
    expect(result.error).toBe("validation");
    expect(result.fields?.[field]).toBe(expected);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("sends the typed values back, so the form re-renders filled in", async () => {
    const result = await submit(
      validFields({ email: "nope", name: "Anna", topic: "automation" }),
    );

    expect(result).toMatchObject({
      status: "error",
      values: {
        email: "nope",
        name: "Anna",
        topic: "automation",
        message: VALID_MESSAGE,
      },
    });
  });

  it.each(["crypto", "ai-chat"])(
    "refuses a topic outside the list (%s; ai-chat was retired 12-02)",
    async (topic) => {
      const result = await submit(validFields({ topic }));

      expect(result).toMatchObject({ status: "error", error: "validation" });
      expect(mocks.send).not.toHaveBeenCalled();
    },
  );

  it("refuses a budget outside the list", async () => {
    const result = await submit(validFields({ budget: "1m-plus" }));

    expect(result).toMatchObject({ status: "error", error: "validation" });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("accepts each of the round-4 topics and names it in the owner's email", async () => {
    const result = await submit(validFields({ topic: "git-cicd" }));

    expect(result.status).toBe("success");
    expect(ownerMail().text).toContain("Topic:   Git & CI/CD");
  });

  it("sends a pill's template as it is, with only an email filled (round 5), and with the name in it (round 6)", async () => {
    for (const name of ["", "Josh"]) {
      const result = await submit({
        email: VISITOR,
        topic: "powerbi",
        ...(name ? { name } : {}),
        message: topicMessage("powerbi", name),
      });
      expect(result, name).toEqual(SENT);
    }
    // The second round's owner mail (each round sends the owner's, then the visitor's).
    expect(mocks.send.mock.calls[2]![0].text).toContain(
      "Hello Kirill, this is Josh. I need a Power BI report",
    );

    expect(ownerMail().text).toContain("Topic:   Power BI report");
  });

  it("refuses the bare 'Other' opening and sends it with the visitor's words (round 5)", async () => {
    const other = { template: topicMessage("other") };
    const bare = await submit({
      email: VISITOR,
      topic: "other",
      message: other.template,
    });

    expect(bare).toMatchObject({
      status: "error",
      error: "validation",
      fields: { message: contact.errors.messageOther },
    });
    expect(mocks.send).not.toHaveBeenCalled();

    const result = await submit({
      email: VISITOR,
      topic: "other",
      message: `${other.template}a Looker Studio migration`,
    });
    expect(result).toEqual(SENT);
    expect(ownerMail().text).toContain("Topic:   Other");
  });

  it("promises the owner's reply time in the visitor's copy", async () => {
    await submit();

    expect(visitorMail().text).toContain(
      "Thanks for writing. I reply within a few hours.",
    );
  });

  it("accepts a message of exactly 10 characters after trimming", async () => {
    const result = await submit(validFields({ message: "  abcdefghij  " }));

    expect(result.status).toBe("success");
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });
});

describe("submitContactForm — rate limit", () => {
  const RATE_LIMITED = {
    status: "error",
    error: "rate_limited",
    message: fill(contact.errors.rateLimited, {
      email: siteConfig.contactEmail,
    }),
  };

  it("allows 3 messages per IP an hour and refuses the 4th, keeping the values", async () => {
    const action = await loadAction();

    for (let i = 0; i < 3; i++) {
      const ok = await action(
        IDLE,
        formData(validFields({ email: `v${i}@example.com` })),
      );
      expect(ok.status).toBe("success");
    }

    const blocked = await action(IDLE, formData(validFields()));
    expect(blocked).toMatchObject({
      ...RATE_LIMITED,
      values: { email: VISITOR },
    });
    expect(mocks.send).toHaveBeenCalledTimes(6); // 3 × (notification + copy)
  });

  it("allows 5 messages per address a day across IPs and refuses the 6th", async () => {
    const action = await loadAction();

    for (let i = 0; i < 5; i++) {
      setIp(`198.51.100.${i}`);
      expect((await action(IDLE, formData(validFields()))).status).toBe(
        "success",
      );
    }
    setIp("198.51.100.99");
    expect(
      await action(
        IDLE,
        formData(validFields({ email: VISITOR.toUpperCase() })),
      ),
    ).toMatchObject(RATE_LIMITED);
  });

  it("does not limit a different IP because of the first IP's hits", async () => {
    const action = await loadAction();

    for (let i = 0; i < 4; i++) {
      setIp("198.51.100.1");
      await action(IDLE, formData(validFields({ email: `a${i}@example.com` })));
    }

    setIp("198.51.100.2");
    const other = await action(IDLE, formData(validFields()));

    expect(other.status).toBe("success");
  });

  it("keys off the first entry of a multi-hop x-forwarded-for chain", async () => {
    const action = await loadAction();

    for (let i = 0; i < 3; i++) {
      setIp("203.0.113.9, 70.41.3.18, 150.172.238.178");
      await action(IDLE, formData(validFields({ email: `b${i}@example.com` })));
    }

    setIp("203.0.113.9");
    const blocked = await action(IDLE, formData(validFields()));

    expect(blocked).toMatchObject(RATE_LIMITED);
  });

  it("still works when x-forwarded-for is absent", async () => {
    setIp(null);

    expect((await submit()).status).toBe("success");
  });

  it("does not count invalid or dropped submissions against the limit", async () => {
    const action = await loadAction();

    for (let i = 0; i < 10; i++) {
      await action(IDLE, formData(validFields({ email: "nope" })));
      await action(IDLE, formData(validFields({ website: "bot" })));
    }
    const result = await action(IDLE, formData(validFields()));

    expect(result.status).toBe("success");
  });
});

describe("submitContactForm — not configured", () => {
  it("returns the server error naming the owner's address when there is no API key", async () => {
    mocks.getContactConfig.mockReturnValue({ ...CONFIG, apiKey: undefined });

    const result = await submit();

    expect(result).toMatchObject({
      status: "error",
      error: "server",
      message: SERVER_ERROR,
    });
    expect(mocks.resendCtor).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});

describe("submitContactForm — delivery failures", () => {
  const FAILED = {
    status: "error",
    error: "server",
    message: SERVER_ERROR,
    values: { email: VISITOR, message: VALID_MESSAGE },
  };

  it("reports failure when Resend returns an error object, and sends no copy", async () => {
    mocks.send.mockResolvedValueOnce({
      data: null,
      error: { name: "validation_error", message: "domain not verified" },
    });

    expect(await submit()).toMatchObject(FAILED);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it("reports failure without crashing when Resend throws", async () => {
    mocks.send.mockRejectedValueOnce(new Error("ECONNRESET"));

    expect(await submit()).toMatchObject(FAILED);
  });

  it("reports failure when the Resend constructor throws", async () => {
    mocks.resendCtor.mockImplementationOnce(function () {
      throw new Error("Missing API key");
    });

    expect(await submit()).toMatchObject(FAILED);
  });

  it("still succeeds when the best-effort copy throws", async () => {
    mocks.send
      .mockResolvedValueOnce({ data: { id: "msg_1" }, error: null })
      .mockRejectedValueOnce(new Error("recipient bounced"));

    expect(await submit()).toEqual(SENT);
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it("still succeeds when the copy returns an error object", async () => {
    mocks.send
      .mockResolvedValueOnce({ data: { id: "msg_1" }, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { name: "not_found", message: "nope" },
      });

    expect(await submit()).toEqual(SENT);
  });
});
