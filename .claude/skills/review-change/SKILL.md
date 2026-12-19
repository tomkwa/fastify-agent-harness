---
name: review-change
description: Review a diff for correctness, architecture, access control, test gaps and weakened checks, with evidence for each finding.
---

# Review a change

For changed symbols, use `trace-impact` to find call sites to inspect. Use source search for missing or stale edges. Keep review read-only.

1. Determine the intended base and inspect both staged and unstaged changes, plus new files. Review the requested scope without editing unless the task also asks for fixes.
2. Trace the public operation through the two modules. Check money handling, repeat requests, partial failure, error propagation, adapter mapping and resource cleanup.
3. Compare the registry, manifests, facade exports and actual dependency graph. Check raw SQL and runtime privileges independently of Kysely types.
4. Inspect changed tests and guardrails. Look for disabled checks, exceptions, lowered thresholds, changed assertions, new ignore paths and imports from private subpaths.
5. Report concrete findings ordered by impact. Include the relevant file, triggering input or call path, observed behavior and smallest corrective action. List unverified paths even when there are no findings.

Run `pnpm check` for trusted code. Add `pnpm test:db` for SQL and `pnpm test:harness` for policy changes. State exactly which checks completed.
