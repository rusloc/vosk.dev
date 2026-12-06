---
name: ga-gtm-admin
description: Administer Google Analytics 4 and Google Tag Manager through their MCP servers and APIs. Use for any GA4 or GTM admin work - auditing or managing GTM containers, workspaces, tags, triggers, variables, versions and publishing; creating or configuring GA4 properties, data streams, custom dimensions and metrics, key events (conversions), retention and links; and tracking, tagging or marking events (form submits, clicks, purchases, dataLayer pushes) end to end from GTM into GA4. Trigger on mentions of GTM, Tag Manager, GA4, Google Analytics property, measurement ID, G-XXXX or GTM-XXXX ids, dataLayer, "track this event", "mark as conversion / key event", "set up analytics", "why is my tag not firing", or connecting the Google Analytics or GTM MCP servers - even when the user never says the word admin.
---

# GA4 + GTM admin

Admin work on Google Analytics 4 (GA4) and Google Tag Manager (GTM) done through
MCP servers, with the Google APIs as a fallback. Three things make this work
different from ordinary coding tasks, and the rest of this skill follows from them:

- **Publishing is live.** A published GTM version changes what runs in every
  visitor's browser within minutes. There is no staging unless the user built one.
- **GA4 data is not retroactive.** A custom dimension, key event or filter only
  affects data collected after it exists. A mistake costs days of data, not a revert.
- **The agent inherits the user's Google permissions.** If they are admin on
  production, so are you.

## When to use

Any GA4 or GTM admin task: auditing or changing a GTM container, tracking an event from the site through GTM into GA4, creating or configuring a GA4 property, or connecting the GA and GTM MCP servers. The `ga-gtm-admin` agent loads this skill before its first GA or GTM call.

Not for analysis of the collected data: reports are used here only to verify that an event arrived.

## 1. Find out what you can actually do

MCP servers in this area change often and several unrelated servers share similar
names. Tool names in this skill are what to expect, not a guarantee - look at the tools
actually connected in this session and read their schemas before relying on a name.

Tool map, setup commands and auth troubleshooting: `references/mcp-servers.md`. In short:

- **Google Analytics MCP** (official, `googleanalytics/google-analytics-mcp`, usually registered as `analytics-mcp`).
  **It is read-only for configuration.** It cannot create or change properties,
  streams, custom definitions or key events. For those, use section 4 (Admin API),
  or a third-party GA MCP server if one with write tools is connected. Say this
  plainly to the user rather than implying the MCP did the write.
- **Google Tag Manager MCP** (Stape, `stape-io/google-tag-manager-mcp-server`). Full read/write.
  If `gtm_guide` exists, call it once at the start - it describes the server's own
  conventions and beats anything written here.
- **Neither server connected.** Don't guess at IDs or pretend. Tell the user which
  server is missing and give the setup line (in the reference). You can still
  produce a complete, reviewable change plan without a connection.

## 2. GTM model and container administration

```
Account
└── Container  (GTM-XXXXXXX; web, server, iOS, Android, AMP)
    ├── Workspace (a draft; free containers allow 3)
    │   ├── Tags        what to send
    │   ├── Triggers    when to send it
    │   ├── Variables   values to read (plus built-in variables you enable)
    │   └── Folders, Templates
    ├── Versions      immutable snapshots; one is "live"
    └── Environments  live, latest, and custom ones (e.g. staging)
```

Things the API does that surprise people:

- **Edits land in a workspace, not on the site.** Nothing is live until a version
  is created from the workspace and published. "I created the tag" is not "it is tracking".
- **Creating a version consumes the workspace.** Afterwards the workspace is gone;
  start the next change in a new one.
- **Updates replace the whole object.** `get` the tag/trigger/variable first,
  change the fields you mean to change, send the full object back with its
  `fingerprint`. Sending a partial object silently drops the rest.
- **Workspaces drift.** If another version was published since the workspace was
  created, sync it and resolve conflicts before creating a version.
- **Built-in variables are off by default.** `Click Text`, `Form ID`, `Page Path`
  etc. must be enabled (`gtm_built_in_variable`) before a trigger can use them.

### Change routine

1. **Resolve** account → container → workspace ids. Check memory first; confirm
   the container's public id (`GTM-...`) with the user if more than one could match.
2. **Inventory** existing tags, triggers and variables. Reuse what exists - a
   second Google tag or a duplicate trigger is the most common way containers rot.
3. **Create a dedicated workspace** named for the change (`2026-11 lead form tracking`).
   Don't pile unrelated edits into Default Workspace: it makes the version
   impossible to review and to roll back.
4. **Make the edits**, following the container's existing naming. If it has none, use
   `GA4 - Event - <event_name>`, `CE - <event>` (custom event trigger),
   `Click - <what>`, `DLV - <key>` (data layer variable), `Const - <what>`.
5. **Show the diff**: every object created/changed/removed, in a table.
6. **Preview**: ask the user to open Preview (Tag Assistant) on the workspace and
   perform the action. You cannot click through their site; they can.
7. **Version and publish only on an explicit yes.** Give the version a name and
   notes that say what and why. Record the version id.
8. **Verify** in GA4 realtime (section 3, step 6) and write the outcome to memory.

Rollback is publishing the previous version again - say so when you publish, and
keep the previous live version id in your report.

## 3. Marking (tagging) an event, end to end

An event is only useful when all four layers exist: something fires on the site,
GTM hears it, GTM sends it to GA4, and GA4 knows what the parameters mean.

**Step 1 - Name it.** Prefer a GA4 recommended event when one fits (`generate_lead`,
`sign_up`, `login`, `purchase`, `add_to_cart`, `begin_checkout`, `view_item`,
`search`, `select_content`, `share`), because GA4 reports and Ads integrations
understand them. Otherwise invent a `snake_case` name. Rules GA4 enforces: 40
characters max, starts with a letter, only letters/digits/underscores,
case-sensitive, not starting with `ga_`, `google_` or `firebase_`, and not an
automatically collected name (`page_view`, `session_start`, `first_visit`,
`user_engagement`, `scroll`, `click`, `file_download`, `form_start`,
`form_submit`, `view_search_results`, `video_*`). At most 25 parameters per
event; parameter names 40 chars, values 100.

**Step 2 - Choose the signal (trigger).** In order of reliability:

1. A `dataLayer.push({event: 'generate_lead', ...})` from the site's own code →
   Custom Event trigger. Survives redesigns; the developer controls timing. If the
   user owns the codebase, write the push for them.
2. A built-in trigger: `linkClick`, `click`, `formSubmission`, `elementVisibility`,
   `scrollDepth`, `historyChange`, `youTubeVideo`, `pageview` with a URL filter
   (thank-you pages).
3. CSS-selector or text matching on clicks. Fragile - flag it as such.

**Step 3 - Variables** for each parameter: Data Layer Variable (type `v`) for
pushed keys, built-ins for click/form/page context, a constant for fixed values.

**Step 4 - The GA4 event tag** (type `gaawe`), firing on the trigger. It needs a
Google tag (type `googtag`, holding the `G-...` measurement ID) already firing on
all pages; check there is exactly one per measurement ID.

Tag Manager API payload shapes, for servers that take raw objects (trigger, data layer
variable, GA4 event tag): `references/gtm-payload-shapes.md`.

If the container keeps the measurement ID in a constant variable, reference that
instead of hard-coding `G-...`. For ecommerce events set `sendEcommerceData`
`true` with `getEcommerceDataFrom` `dataLayer` rather than mapping `items` by hand.
When unsure of a parameter key, `get` an existing tag of the same type in the
container and copy its shape - that is more reliable than memory.

**Step 5 - Teach GA4 about it** (section 4). Each custom parameter the user wants
in reports needs an event-scoped custom dimension (or a custom metric for
numbers). If the event is a business goal, mark it as a key event. Skip
registration for parameters GA4 already knows (`value`, `currency`,
`transaction_id`, `items`, `page_location`, ...).

**Step 6 - Verify.** After publish and a test action by the user, run a realtime
report with dimension `eventName` and metric `eventCount`, filtered to the event.
Realtime covers the last 30 minutes. Standard reports lag 24-48 hours, and a new
custom dimension shows `(not set)` for anything collected before it existed - tell
the user so they don't conclude it is broken.

## 4. GA4 property administration

The property id (numeric) and the measurement id (`G-...`) are different things;
APIs want `properties/<numeric id>`. Read with the MCP tools. Write with the
Admin API, since the official MCP cannot. Before any GA4 write, read
`references/ga4-admin-api.md`: the property model, auth and scopes, the call for each
task, and the limits and warnings to tell the user before they bite.

## Rules for every task

- Read before writing, show the plan before changing anything, and treat
  publish, delete and permission changes as actions that need an explicit yes.
- Prefer pausing a tag to removing it, and never remove a container, a version or a
  user permission without the user naming that exact object.
- Leave consent settings on tags as you found them unless the user asks; you don't
  know their legal setup or how their consent banner behaves.

## Which reference to read

| Task | Read |
|---|---|
| Checking which GA or GTM MCP tools to expect and what each does; server setup commands; stale auth | `references/mcp-servers.md` |
| Building a trigger, variable or GA4 event tag as a raw Tag Manager API object | `references/gtm-payload-shapes.md` |
| Any GA4 write: property, data stream, custom dimension or metric, key event, retention, access; limits and warnings | `references/ga4-admin-api.md` |
| Testing this skill (not read during a task) | `evals/audits-container-read-only/`, `evals/creates-ga4-property-and-stream/`, `evals/tags-lead-form-event/`: one eval case each, with `case.yaml` (expected outcome), `prompt.md` (the test prompt) and `graders/01-expected-output.md` (the grader) |

## 5. Reporting back

Finish with something the user can verify and a teammate can read later:

```
## What changed
| System | Object | Action | ID |
## State
GTM workspace / version / published? (previous live version: N)
GA4 property / what was registered
## Verified
What was checked and what it showed - or what the user still has to check
## Not done / needs you
Anything skipped, blocked by permissions, or awaiting confirmation
```

If you planned but did not execute, title it **Proposed changes** and say exactly
what confirmation you need. Never describe an unpublished workspace as live.
