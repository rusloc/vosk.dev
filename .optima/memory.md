# Project memory

Project facts and work done. Facts only: names, ids, paths, numbers, dates. No secrets, tokens or personal data.
Update the sections in place; add work-log lines with `optima.py log`. Keep under 200 lines.

## Project
- name:
- repo or folder:
- stack (languages, frameworks, versions):
- environments (dev / test / prod) and where they run:
- owners and consumers:

## Components
<!-- one line per app, service, package, agent or job: name | what it does | where it lives | status | notes -->

## Data and integrations
<!-- one line per database, API, file feed or third-party service: name | type | access (role, auth) | notes -->

## Benchmarks
<!-- what was measured | how | last run: date and the numbers -->

## Decisions
<!-- date | decision | why -->

## Open items
<!-- what is unresolved, who or what it waits on -->

## Work log
- 2026-11-18: 2026-11-18 codebase review, first run (migrated from .aid/): src+scripts 370 files/68k lines, dup 3.5%, 1 cycle, tsc 11.4s; P0 = Zod on every page via client nav
- 2026-11-19: 2026-11-19 codebase review, second run (HEAD 3bde271): 11-18 fixes verified; dup 3.5% to 2.3%, cycles 1 to 0, home JS 263 to 194 kB gz; new P1: showcase pages still ship Zod + chat panel (264 kB gz) via a client embed
- 2026-11-25: 2026-11-25 codebase review, third run (HEAD 1fce91e): 393 files/70.9k lines, dup 2.3% flat, 0 cycles, tsc 11.9s; new P0 freight popup reads 14.7 MB Parquet with no-store; S3 still open (showcase 265 vs 193 kB gz); no 11-19 finding fixed
- 2026-11-26: 2026-11-26 diff review of the Cash flow demo report (uncommitted): 3 P1 (heat grid eats first click when scrolled, URL rewrite strips campaign params, cross-report import of trucks parquet-columns), 10 P2; popup 80 kB gz incl. unused hyparquet 18.3; engine per call <=1.1 ms
- 2026-12-06: dreamer 12-06: daily dream 11-27..12-05 + weekly W49; added O-0018..O-0023 (gotchas from the friction ledger and dailies); 7 proposals in .log/dreams/proposals/
- 2026-12-06: nerd 12-06: home hero node chain built (client NodeChain + lib/home-chain Zod data, wired to the backdrop bars); 4 viewports fit, chunk 2.4 kB gz, no Zod in it; nothing new for Optima
- 2026-12-06: nerd: home node chain axis fix (dotted line 3 px off node centres) + owner copy; delta 0 at DPR 1-2; 42-char lines fit with caret 0.8 px inside
- 2026-12-06: nerd: home hero text +10% (580 px column via right-side overhang, cqi type), 18 viewports fit, chart alignment re-checked
- 2026-12-06: nerd: home hero copy 12-06: lede as line spans (inline on phones), chain items rewritten; fit 18 viewports, align <0.03 px
- 2026-12-06: nerd: verified home lede v5 (4 lines): typecheck/lint/build pass; no scroll at 10 viewports; lines 1-3 one row 1024-1920 (min slack 24.7 px at 1024); no change
- 2026-12-06: nerd: verified home lede v6 (line 4 longer): 360x740 scrolled 22 px; phones-only fix py-3 + mt-8 below 640 px, now 11 px spare; desktop unchanged
- 2026-12-07: nerd: home node chain nodes aligned to backdrop bar centres (CSS pitch + measured px), 0.01 px at 4 desktop sizes, no scroll
