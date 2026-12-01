import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Turn off ESLint rules that conflict with Prettier formatting.
  prettier,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Retired features kept for reference only — not built, not linted.
    ".archive/**",
    // The P&L design mockup: reference material with a minified bundle, not site code.
    "docs/pnl/design-mockup/**",
    // The trail: reports, and design exports with vendored React bundles (11-20, the ad landing page), not site code.
    ".log/**",
    // Microsoft Foundry showcases: Python + Azure, not site code (CLAUDE.md § Stack, 12-01).
    "foundry/**",
  ]),
]);

export default eslintConfig;
