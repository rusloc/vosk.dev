# Optima

Field knowledge: tricky things learned on real systems and real tasks. Dry, one finding per entry, fact plus rule.
Managed with `optima.py`. Do not hand-edit the meta line.

- kinds: gotcha (a tool or system behaves unexpectedly) | oops (our mistake and how to avoid it) | aha (a technique that worked, measured)
- areas: arch, code, data, sql, api, ai, config, runtime, deps, test, perf, security, ui, delivery, ops, tooling, docs
- status: suspected (seen once, unverified) | confirmed (seen twice or verified) | retired (no longer true)
- limits: title 90, finding 280, do 200, evidence 200 characters

## Entries

### O-0007 | gotcha | tooling | Inventory scan resolves path aliases only from a tsconfig in the target dir
- finding: Scanning src/ found no tsconfig there, so every @/ import fell out of the graph: 57 false orphans, fan-in undercounted (28 vs 38 on the top file), cycles checked on relative imports only.
- do: Run the scan on the folder that holds tsconfig.json and check the 'Aliases resolved' line before trusting fan-in, orphans or cycles.
- evidence: 2026-11-25: scan on export root with tsconfig printed 'Aliases resolved: @/'
- meta: status=confirmed; seen=2; first=2026-11-18; last=2026-11-25; scope=general

### O-0008 | gotcha | tooling | Longest-function list can credit a big factory's length to a tiny arrow above it
- finding: The scan reported an 850-line 'nonEmpty' at a 3-line arrow const; the 845-line function was the factory declared five lines below it. Names in the list are approximate.
- do: Open each longest-function lead at its line and read the real enclosing function before citing its name or length.
- evidence: 2026-11-25: scan credited 850 lines to nonEmpty at marketing chat-tools :125; real factory createChatTools :130 is 845
- meta: status=confirmed; seen=3; first=2026-11-18; last=2026-11-25; scope=general

### O-0009 | gotcha | perf | A Zod-validated env module reachable from one client component ships Zod to every page
- finding: A layout-level client nav imported site config for one string; config imported an env module that parses with Zod v4 at load. The build put a 283 kB raw / 64 kB gzip Zod chunk on every route.
- do: Grep 'use client' files for imports of config/env modules; pass the few values as props from the server, and mark env and config modules server-only.
- evidence: 2026-11-25 build: showcase pages 265 kB gz vs 193 kB, 65 kB chunk with Zod via a client embed importing env
- meta: status=confirmed; seen=4; first=2026-11-18; last=2026-11-25; scope=general

### O-0010 | gotcha | delivery | next/font/google downloads fonts at build time, so a CI build can fail on the network
- finding: Next 16 next/font/google fetches the font files during the build. On Vercel 3 of 5 production builds in one day failed with module-not-found on the font CSS; the same commits built locally and on other runs.
- do: Self-host fonts with next/font/local (files in the repo) for production builds; after every push read the deploy state, not only the push.
- evidence: Vercel deploys 2026-11-18 11:46, 13:09, 17:46 ERROR (IBM Plex Sans, Manrope); 12:31, 13:01 READY
- meta: status=confirmed; seen=1; first=2026-11-19; last=2026-11-19; scope=general

### O-0011 | gotcha | perf | A client component a server page imports ships on every render of that route, used or not
- finding: A server page rendered a client embed only for one platform branch; the embed and its env-schema import were in the first-load chunks of every page of that dynamic route, including pages that never render it.
- do: Wrap branch-only client components in next/dynamic (a client lazy wrapper) and pass config as props; check a page that never renders the branch for the component's strings.
- evidence: Second sighting: same route measured 2026-09-27 (a chart bundle shipped to iframe-only pages until moved behind a client next/dynamic wrapper)
- meta: status=confirmed; seen=2; first=2026-11-19; last=2026-11-19; scope=general

### O-0012 | gotcha | tooling | git archive piped straight into tar fails in Git Bash on Windows
- finding: git archive HEAD | tar -x gave 'This does not look like a tar archive' in Git Bash; writing the archive with -o and extracting the file worked.
- do: On Windows write git archive to a file with -o, then tar -xf it; use that HEAD export to scan committed code while the tree holds uncommitted work.
- evidence: 2026-11-25: git archive -o file then tar -xf worked; HEAD export scanned 393 files
- meta: status=confirmed; seen=2; first=2026-11-19; last=2026-11-25; scope=general

### O-0013 | gotcha | tooling | GNU tar in Git Bash reads a drive-letter archive or -C path as a remote host
- finding: tar -xf with -C C:/... failed with 'Cannot connect to C: resolve failed': GNU tar treats 'host:path' as a remote archive. Relative paths worked.
- do: In Git Bash cd into the target folder and pass relative paths to tar, or add --force-local.
- evidence: 2026-11-25 review run, Git Bash on Windows 11
- meta: status=suspected; seen=1; first=2026-11-25; last=2026-11-25; scope=general

### O-0014 | gotcha | perf | A codec object holding a reader keeps that reader's library in the client chunk
- finding: A factory took {readRows, checkRows} and returned a browser source that calls only checkRows; the object reference kept readRows and its Parquet library in three client chunks (18 kB gz) though production never calls it.
- do: Split node-only readers into their own module imported by tests and scripts; pass the client path only the functions it calls. Verify by grepping the chunk for a library string.
- evidence: 2026-11-26 Next 16 build: a 7th report popup whose browser path calls only checkRows still loads the 18.3 kB gz hyparquet chunk via the codec object
- meta: status=confirmed; seen=2; first=2026-11-25; last=2026-11-26; scope=general

### O-0015 | gotcha | perf | cache: no-store as a fix for range-request cache errors re-downloads big static files
- finding: Parallel HTTP range reads of one URL hit a Chromium cache error; the workaround fetch option no-store makes every page load refetch the file, here about 15 MB of Parquet column chunks.
- do: Serialize or coalesce range reads of one URL instead of disabling the cache; when no-store stays, size the bytes it refetches and report them.
- evidence: 2026-11-25 review: 4.90 + 9.81 MB of column chunks read per open, from Parquet metadata; wire bytes not measured
- meta: status=suspected; seen=1; first=2026-11-25; last=2026-11-25; scope=general

### O-0016 | gotcha | tooling | tsx run from a scratch folder ignores NODE_PATH for bare imports
- finding: A .tsx bench script kept outside the repo failed on 'react' with tsx 4.23 even with NODE_PATH set; resolution starts at the script's own folder. Absolute paths to the repo's node_modules entry files worked.
- do: For scratch benches of repo code, import packages by absolute path to node_modules entry files (react/index.js, react-dom/server.node.js) and pass --tsconfig for aliases.
- evidence: 2026-11-26, Node 24.19, tsx 4.23.15, Windows Git Bash
- meta: status=suspected; seen=1; first=2026-11-26; last=2026-11-26; scope=general

### O-0017 | gotcha | ui | A focus handler that scrolls to a keyboard cursor can swallow the first mouse click
- finding: A focusable SVG grid set its cursor to cell 0,0 on focus and scrolled it into view. Mousedown focuses first, so on a scrolled grid the content moves before mouseup and the click lands on the common ancestor, not the cell.
- do: Set the cursor from pointerdown (the clicked cell) before focus, or only on :focus-visible; never scroll content inside a focus handler that a mouse click can trigger.
- evidence: 2026-11-26 code read of a heatmap view, not reproduced in a browser
- meta: status=suspected; seen=1; first=2026-11-26; last=2026-11-26; scope=general

### O-0018 | gotcha | tooling | Long quoted heredocs in the Bash tool fail: 'unexpected EOF while looking for matching'
- finding: On Windows Git Bash, Bash-tool commands that carried a long quoted heredoc (python or node scripts, Python string-replace edits of source files) with mixed quotes failed before running: 46 hits on 7 days, in main and 5 agent types. Short heredocs worked.
- do: Write any script over ~30 lines with the Write tool to the scratchpad and run the file; edit source with the Edit tool, not a replace script piped through a heredoc.
- evidence: dream.py friction 2026-11-09..2026-12-04: 46 cmd_fail 'unexpected EOF', samples 12-03 (oc_test.py, ui.py, pick.js)
- meta: status=confirmed; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=dreamer

### O-0019 | gotcha | tooling | A project-bound Vercel MCP rejects list_deployments when projectIds is passed
- finding: With the Vercel MCP connected through a project-specific URL, list_deployments with projectIds returned 400 'Cannot specify both projectId and projectIds': the server already sets projectId.
- do: Call list_deployments with only limit/target when the MCP URL is project-bound; pass no project id at all.
- evidence: 7 tool_error hits, 6 sessions, 4 days, 2026-11-16..2026-12-02
- meta: status=confirmed; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=dreamer

### O-0020 | gotcha | web | prettier-plugin-tailwindcss trims the leading space of a concatenated class fragment
- finding: Formatting collapsed the leading space in a conditional fragment like ' lg:p-5', so concatenation glued two classes ('sm:p-6lg:p-5') and the variant silently stopped applying. Seen twice in one month.
- do: Give each branch a whole class string as a separate cn/clsx argument; never rely on a space at the start or end of a fragment. Grep the formatted file for glued variants.
- evidence: daily 2026-11-26 (cash flow) and 2026-11-27 #bug 6
- meta: status=confirmed; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=dreamer

### O-0021 | gotcha | sql | text || a catalog "char" column fails with 42725 operator is not unique
- finding: Concatenating text with pg_class.relkind (type "char") in a Postgres catalog query raised 42725 'operator is not unique: text || "char"'.
- do: Cast "char" catalog columns (relkind, relpersistence, prokind) to text before concatenating: relkind::text.
- evidence: qa-test-hunter RLS audits 2026-11-27 and 2026-12-03, Supabase execute_sql
- meta: status=confirmed; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=dreamer

### O-0022 | gotcha | tooling | An owner's 'go' relayed in a subagent brief does not pass the permission check
- finding: A subagent's paid run was denied though the brief quoted the owner's 'ok go'; a chat reply also did not answer an open tool prompt. Only the owner's own message or the prompt itself counts as approval.
- do: For paid, destructive or DDL steps, have the subagent prepare and return the exact command; the main session runs it after the owner's own 'go', or the owner answers the prompt.
- evidence: daily 2026-12-02 (chat reply vs prompt) and 2026-12-03 #bug (read-docs --go denied in an agent)
- meta: status=confirmed; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=dreamer

### O-0023 | gotcha | tooling | The agent shell has no GitHub SSH key, so git fetch fails here
- finding: git fetch in this repo's agent shell failed with 'Permission denied (publickey)': 13 hits on 3 days while checking what the owner had pushed.
- do: Do not fetch. Read push state from the local origin/main ref after the owner's own push, or from Vercel list_deployments.
- evidence: dream.py friction 2026-11-28..2026-12-03, 13 hits, main sessions
- meta: status=confirmed; seen=1; first=2026-12-06; last=2026-12-06; scope=project; agent=dreamer

### O-0024 | oops | web | Right-aligned dotted background sat half a tile off the axis it should trace
- finding: A repeat-x radial-gradient dot tile, right-aligned in a box, draws its last dot half a tile inside the box edge. Box edge set to the node centre left the dotted line 2-3 px off the nodes; users saw it at 1.5 zoom.
- do: Centre decorations on one CSS variable axis: extend a dotted box half a tile past it, centre shapes with left/right 0 + auto margins. Verify centres numerically, not by eye at DPR 1.
- evidence: 12-06: rect delta 3 px before, 0.000 after; pixel centroid <=0.17 px at DPR 1/1.25/1.5/2
- meta: status=suspected; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=nextjs-react-nerd-reviewer

### O-0025 | aha | web | Padding % aligns a wider block with a centred frame without vw
- finding: A full-width block with padding-inline max(gutter, 50% - (frame content)/2) puts its content edge exactly on a centred max-width frame's edge: padding % is of the containing block, which excludes a reserved scrollbar gutter; 100vw does not.
- do: To let one side of a hero outgrow the site frame, drop its max-width and set each side's padding from 50% minus half the frame; subtract the overhang on one side only. Never use 100vw for it.
- evidence: 12 viewports DPR 1-2, text-to-logo edge delta 0.0 px at all; 1024 window layout 1009 (gutter 15), 2026-12-06
- meta: status=suspected; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=nextjs-react-nerd-reviewer

### O-0026 | gotcha | tooling | Headless Edge with a relative --user-data-dir never opens its debug port
- finding: Spawned from Node in Git Bash with --user-data-dir=./shots/profile-N, Edge never answered /json on the debug port within 30 s; the same args with an absolute C:/ path answered in under 4 s.
- do: Pass headless Edge an absolute drive-letter --user-data-dir (and output dir) when driving it over CDP from a script.
- evidence: two failed runs vs instant start with C:/... path, 2026-12-06
- meta: status=suspected; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=nextjs-react-nerd-reviewer

### O-0027 | gotcha | code | A union-annotated const narrows to its value, so typeof on its object loses the union
- finding: const x: string | string[] = [...] put in an object made typeof obj give string[], not the union; a sibling object typed as typeof obj then rejected a plain string (TS2322).
- do: To keep a wide type inside an inferred object, return it from a function with a declared return type, e.g. const lines = (...l: string[]): Lede => l; avoid an as cast.
- evidence: tsc --noEmit TS2322 on a sibling dictionary, fixed by the typed helper, 2026-12-06
- meta: status=confirmed; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=nextjs-react-nerd-reviewer

### O-0028 | oops | code | A string edit that ended on a space glued two Tailwind classes; build stayed green
- finding: An exact-replace edit whose old and new text both ended in a space lost that space, joining two classes into one unknown token (sm:py-10lg:max-w-none). tsc, eslint and next build all passed; prettier --check flagged it.
- do: End edit strings on a non-space token, never at a space between classes. After editing a className, run prettier --check on the file or grep for glued variants before building.
- evidence: 2026-12-06 hero edit; prettier diff showed the glued token; fixed and rebuilt
- meta: status=suspected; seen=1; first=2026-12-06; last=2026-12-06; scope=general; agent=nextjs-react-nerd-reviewer

### O-0029 | gotcha | security | Read deny rules on .env* do not stop a recursive grep run through Bash
- finding: Deny rules on .env* gate the file tools only. A recursive grep run in the shell opens every file under its path, .env files included; shell prefix denies cannot match it. Seen twice in two weeks: a secret scan, an id search.
- do: On every recursive search pass --exclude='.env*' (grep) or --glob '!.env*' (rg); never search a folder that may hold secrets without it. Prefer a hook that refuses the command.
- evidence: daily 2026-11-25 #10 (.env.example opened by a scan); daily 2026-12-06 #14 (.env.local opened, name only)
- meta: status=confirmed; seen=1; first=2026-12-07; last=2026-12-07; scope=general; agent=dreamer

### O-0030 | aha | web | Align in-flow items to a fixed vh decoration: pitch in CSS, offset measured
- finding: Items in a centred hero lined up with a fixed, viewport-centred bar column: spacing rows by the bars' vh pitch in CSS left a 2.25 px server-render error (nav vs footer height); a post-hydration measure brought it to 0.01 px with no layout shift.
- do: Space items by the decoration's own CSS units for the server render and a fixed-height box; after hydration write measured px into a per-item CSS variable. Verify centres numerically.
- evidence: 4 desktop sizes, 5 items: SSR 2.23-2.29 px off, measured 0.00-0.01 px; scrollHeight = viewport at all
- meta: status=suspected; seen=1; first=2026-12-07; last=2026-12-07; scope=general; agent=nextjs-react-nerd-reviewer
