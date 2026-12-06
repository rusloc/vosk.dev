<!-- next-id: CAND-002 -->

# Candidates

### CAND-001 · Possible convention: shared abuse counters live in Postgres under an advisory lock, no new store · first seen 2026-12-03

**Where:** `src/lib/livechat/limits.ts` + `store.ts` (per-IP-hash and site-wide counts under one advisory lock); `data/office-cost/sql/005-fixes.sql` `fn_ingest_revision` (5 per sender, 200 in all per 24 h, same lock shape)
**Why interesting:** it is how this repo gets a cross-instance limit without Upstash or a new vendor (CNV-001's per-instance limiter is only the first filter). Two sightings exist, but one is site code and one is SQL for n8n; promote when a third anonymous write path (the Office cost form, if built) uses it. Known weakness: a site-wide cap can be burnt by rotating identities (security review 12-03, finding 3), so a design needs a non-locking fallback.
**Watch for:** the Office cost form's `fn_form_submit`; the Supplier Inbox live page's `fn_live_reserve` (designed 12-04 with the same lock shape as a spend cap, DEC-001; a sighting only once built)
**Tags:** rate-limit, postgres, advisory-lock, anonymous-write, abuse
**Promote-to:** conventions.md (would become CNV-002)
**Expires:** 2027-04-02
