import { describe, expect, it } from "vitest";
import { contact } from "./contact";
import {
  contactFieldErrors,
  contactSchema,
  payloadFromFormData,
} from "./schema";

// The contact form's payload (handoff `contact-form.schema.json`), checked the same way in the browser and the action.

const valid = { email: "a@example.com", message: "A message long enough." };

describe("contactSchema", () => {
  it("accepts the full payload and trims it", () => {
    const r = contactSchema.parse({
      ...valid,
      email: "  a@example.com ",
      name: " Anna ",
      topic: "ai-agent",
      budget: "subscription",
      from: "pnl-suite",
      website: "",
      startedAt: 1764671000000,
    });
    expect(r).toMatchObject({ email: "a@example.com", name: "Anna" });
  });

  it("refuses an unknown field (.strict)", () => {
    expect(contactSchema.safeParse({ ...valid, subject: "x" }).success).toBe(
      false,
    );
  });

  it("refuses a line break in the name or the email (header injection)", () => {
    expect(
      contactSchema.safeParse({ ...valid, name: "A\r\nBcc: x@example.com" })
        .success,
    ).toBe(false);
    expect(
      contactSchema.safeParse({ ...valid, email: "a@example.com\nBcc: b" })
        .success,
    ).toBe(false);
  });

  it("drops a `from` that is not a slug instead of failing", () => {
    const r = contactSchema.parse({ ...valid, from: "<script>" });
    expect(r.from).toBeUndefined();
  });

  it("caps the name at 100 and the email at 254 characters", () => {
    expect(
      contactSchema.safeParse({ ...valid, name: "a".repeat(101) }).success,
    ).toBe(false);
    expect(
      contactSchema.safeParse({
        ...valid,
        email: `${"a".repeat(250)}@example.com`,
      }).success,
    ).toBe(false);
  });
});

describe("payloadFromFormData", () => {
  it("keeps only the schema's keys, reads empty as absent and startedAt as a number", () => {
    const fd = new FormData();
    fd.set("email", valid.email);
    fd.set("message", valid.message);
    fd.set("name", "");
    fd.set("startedAt", "42");
    fd.set("utm_source", "google");
    fd.set("$ACTION_ID_abc", "");
    expect(payloadFromFormData(fd)).toEqual({ ...valid, startedAt: 42 });
  });
});

describe("contactFieldErrors", () => {
  it("gives the page's copy for each field, the first issue only", () => {
    const r = contactSchema.safeParse({ email: "x", message: "short" });
    expect(r.success).toBe(false);
    if (r.success) return;
    expect(contactFieldErrors(r.error)).toEqual({
      email: contact.errors.email,
      message: contact.errors.message,
    });
  });
});
