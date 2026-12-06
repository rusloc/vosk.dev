---
target: front-end-web-dev-guru/references/performance.md, section "`next/font` does the right thing"
kind: fix
class: meaning
evidence: O-0010 (confirmed); 3 of 5 production builds failed on one day (2026-11-18) on font downloads at build time
source: unnamed
risk: low
status: proposed
---

## Problem
The section's example imports from `next/font/google`. That loader downloads font files during the build, so a CI or
hosted build fails whenever the download does. The project moved to self-hosted fonts after 3 of 5 builds failed.

## Change
Replace the example under "### `next/font` does the right thing" with a `next/font/local` example, and add one line
under it:

```
import localFont from "next/font/local";
const inter = localFont({ src: "../fonts/inter-var.woff2", display: "swap", variable: "--font-inter" });
```

`next/font/google` fetches the files at build time; a production build then depends on the network. Commit the woff2
files (check the licence, e.g. OFL) and use `next/font/local`.

## Why here
Layer 3: the skill currently teaches the failing form; a lower layer cannot override what the skill shows.

## Check
Then promote O-0010 to `front-end-web-dev-guru/references/performance.md`.
