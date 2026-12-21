---
name: fix-architecture
description: Diagnose a failed import, package export, layer, registration or cycle rule and repair the offending code at its owner.
---

# Repair a boundary violation

For diagnosis alone, report the rule and evidence without creating a branch or editing. Route any product repair through `.agents/skills/factory/SKILL.md` before editing. Apply it in BUILD after the user separately approves the reviewed SPEC and PLAN.

1. Run `pnpm check:architecture`. Record the rule, importing file, resolved target and dependency direction. Inspect the module registry and both public entries.
2. For a deep, relative or type-only import, locate the public operation or DTO. Use the approved package root. If the target is private, add behavior to its owner instead of re-exporting internals.
3. For a domain or application import of a persistence adapter, move SQL to the operation’s postgres.ts and inject the required operation. For a new reverse edge, move coordination up to the API app and inspect the whole module graph.
4. For a missing registration or unclassified file, place it in the correct existing owner or follow `create-module` when a new module is explicitly required.
5. Re-run the failing check. Avoid new aliases, wildcard exports, suppression comments, computed imports, policy exceptions and changes to check severity. Escalate a genuinely missing policy decision with the exact edge involved.

Run `pnpm check:architecture`, `pnpm check:types` and `pnpm test`. If changing the enforcement itself, add a reproducer and run `pnpm test:harness`.
