---
name: review-change
description: Review a diff for correctness, architecture, access control, test gaps and weakened checks, with evidence for each finding.
---

# Review a change

Delegated reviewers follow only their assigned read-only review contract. Return the ticket and verdict without starting a workflow or another agent. The main agent uses this procedure for a standalone review or factory REVIEW.

For changed symbols, use `trace-impact` to find call sites to inspect. Use source search for missing or stale edges. Keep review read-only.

1. Determine the intended base and inspect both staged and unstaged changes, plus new files. A review alone opens no branch. Route any requested product fix through `.agents/skills/factory/SKILL.md` before editing.
2. Trace the public operation through every module it touches. Check money handling, partial failure, error propagation and adapter mapping. For a save ask: does the look show everything the person decides on, does `input` hold everything the write depends on, and is the rule about a second document checked on `others`, under its lock?
3. Compare the registry, manifests, facade exports and actual dependency graph. Check raw SQL and runtime privileges independently of Kysely types.
4. Inspect changed tests and guardrails. Look for disabled checks, exceptions, lowered thresholds, changed assertions, new ignore paths and imports from private subpaths.
5. Report concrete findings ordered by impact. Include the relevant file, triggering input or call path, observed behavior and smallest corrective action. List unverified paths even when there are no findings.

For a factory review, add one short ownership conclusion to `REVIEW.md`. Name the rule, the owner and the sites checked for a second decision. If unverified, name the gap. A passing import check alone does not establish ownership. Check for an actual new second calculation or a current mismatch. Equivalent input constraints on independent public boundaries alone do not justify a rewrite. When a parameter changes, preserve counterexamples to wrong behavior, including the tie that would round the wrong way. Distinguish exposure in real requests from synthetic counts and agreement between reviewers. Keep optional improvements out of the fix loop.

In factory, P0 and P1 block. A P2 blocks only with evidence of a material loss of coverage or proof. Give the input and wrong result that would slip through. On a follow-up check each pending ID, the patch since the previous reviewed version and affected dependencies. Report any new P0 or P1. Repeating the same objection requires an executable reproducer.

Run `pnpm check` for trusted code. Add `pnpm test:db` for SQL and `pnpm test:harness` for policy changes. State exactly which checks completed.
