<!-- next-id: DEC-002 -->

# Decisions

Durable class: event-based, high confidence on day one, no decay by time; aged only by supersession.

### DEC-001 · Supplier Inbox: public page is replay + video, live runs only on a secret per-prospect page · 2026-12-04

**Decision:** owner, 12-04: "pre-recorded video that goes to YouTube + secret page for live demo if a client appears". Supersedes the 12-01 README line "no Azure credential in Vercel" for the live page only; the public showcase stays replay-only. Design (not yet agreed): `.log/report/2026-12-04-supplier-inbox-live-page-design.md`.
**Why:** a prospect in a call wants to see it run on their own email; a public live page would be an open spend and abuse surface.
**Design direction proposed (owner still to pick):** a second Vercel project built from `foundry/supplier-inbox/` (Python, reuses fops + pipeline so the gated code is the code that runs; the site deployment holds no Azure identity); Vercel OIDC federation to a user-assigned managed identity, no client secret; never the `Foundry User` role for a deployed identity (its definition carries `accounts/listkeys/action` and data actions `Microsoft.CognitiveServices/*`); opaque link token hashed in `supplier_inbox_demo.live_links`, caps reserved in Postgres before any Azure call; half-day free spike decides Python-on-Vercel vs a TypeScript port.
**Reversal cost:** low while unbuilt; medium once the second project, identity and role exist (delete the federated credential + role assignments, drop the tables).
**Applied at:** design report only; nothing built.
**Hits:** 1
**Tags:** foundry, azure, oidc, vercel, live-demo, spend-cap, supplier-inbox
**Confidence:** high (the owner's decision); the design direction is a proposal
**Last-verified:** 2026-12-04
**Related:** CNV-001, CAND-001
**Status:** active
