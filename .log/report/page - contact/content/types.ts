// Content + payload types for /contact.

export type Topic = "powerbi" | "data-engineering" | "automation" | "ai-chat" | "not-sure";
export type Budget = "not-sure" | "under-2k" | "2k-5k" | "5k-12k" | "12k-plus" | "subscription";

export interface ContactPageContent {
  eyebrow: string;
  title: string;                       // H1
  intro: string;                       // supports {replyTime}
  replyTime: string;                   // "24 hours"
  email: string;
  calendarUrl: string | null;          // null hides the "Book a call" row
  linkedinUrl: string;
  topics: { value: Topic; label: string }[];
  budgets: { value: Budget; label: string }[];
  placeholders: { name: string; email: string; message: string };
  privacyNote: string;
  nextSteps: [string, string, string]; // support {replyTime}
  sent: {
    title: string;
    body: string;                      // supports {email}, {replyTime}
    primaryLink: { label: string; href: string };
    resetLabel: string;
  };
  errors: { email: string; message: string; server: string; rateLimited: string };
  prefill: {
    chip: string;                      // supports {title}
    message: string;                   // supports {title}
    topicByKind: Record<string, Topic>;// ShowcaseItem.kind → topic
  };
}

export interface ContactPayload {
  topic?: Topic;
  name?: string;
  email: string;
  message: string;
  budget?: Budget;
  from?: string;                       // showcase slug
  website?: "";                        // honeypot
  startedAt?: number;
}

export type ContactResponse =
  | { ok: true }
  | { ok: false; error: "validation"; fields: Partial<Record<keyof ContactPayload, string>> }
  | { ok: false; error: "rate_limited" | "server" };
