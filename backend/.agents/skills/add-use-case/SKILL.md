---
name: add-use-case
description: During factory BUILD, implement an approved operation in an existing module and test its public behavior.
---

# Implement an operation

Treat direct requests for a new operation or a domain bug fix as product changes. For product edits, follow `.agents/skills/factory/SKILL.md` first. Use the steps below in BUILD once SPEC is approved by the user and PLAN by its reviewer.

If no matching brief is present, run `pnpm brief <owner> <method>`. Inspect the suggested domain and adapter files before adding helpers.

1. Search the owning package and its public entry for the same operation. State one observable success and one rejection before editing.
2. Use the approved CASES test for high risk. Otherwise write the smallest behavioral test that captures the difference. Start with the existing tests under the owner’s `tests/` directory.
3. Put public input and output types in `contracts`. Keep validation and business decisions in `domain`. In `operations/<method>/execute.ts`, call those decisions and coordinate explicit ports.
4. Save as in [the note example](../../../docs/operations.md#operacja-która-zapisuje), which handles repeats and old screens. Keep SQL in the operation’s `postgres.ts`, pure decisions in `decision.ts` and wiring in `infrastructure/create*.ts`. Omit unnecessary files. For HTTP follow `docs/operations.md` and project exactly one method. For cross-module calls follow `module-integration`. Keep foreign schema names and persistence types out of public DTOs.
5. Expose the operation as a method on the public contract and return it from the factory. Re-export only a create<Name> factory and named contract types matching their file names through `src/index.ts`. Register intentionally new public names in the owner’s `exports` array in `tools/architecture/modules.json`. Extend callers through the package name.

Run `pnpm test`, `pnpm check:types` and `pnpm check:architecture`. For a persistence change also run `pnpm test:db`.
