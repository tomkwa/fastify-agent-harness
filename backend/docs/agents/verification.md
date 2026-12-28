# What verification proves

The message of a check says what it enforces. This page says how far a result reaches, and what a pull request needs.

- `pnpm check` (the same as `check:task` and `check:agent`) runs no HTTP, database or mutation test. `pnpm verify` adds them and the tests of the tools. Neither covers `pnpm factory:demo` or, after `pnpm graph:setup`, `pnpm test:graph:live`.
- `pnpm factory prove <id>` ties a full `verify` to the staged files outside `.features/`. `verify` alone leaves no proof. `prove` drops the old proof first, so repeat it after a failure or an interruption.
- HTTP tests are plain `await t.test(...)` calls with a literal title. Each ID of the cards must run and pass exactly once. A skipped or todo test fails even without an ID. If factory cannot read a report, run `pnpm test:http` without a reporter of your own in `NODE_OPTIONS`.
- The Stop hook runs `pnpm check:agent` only while Git shows changes, and HTTP tests only to compare a recorded RED. Pre-commit lints the staged TypeScript files as they are on disk. On `feature/<id>` it accepts only a complete feature or the merge of exactly main. Pre-push runs `pnpm check` on the commit being pushed, but not for a `blocked/` branch or a deletion.
- After changing a hook or its command run `pnpm test:hooks` and `pnpm test:brief`.

## Test strength

- Mutation needs 80 percent overall, always measured from scratch. Then `pnpm check:survivors` fails with `TEST-001` for a single surviving change of logic. Only the message text at the start of `new Error`, `new TypeError` or `new RangeError` does not count, the text of a status does.
- `NoCoverage` prints a `NOTE`: name the HTTP test that runs this code. A package whose rules no unit test runs fails with `TEST-002`.
- [price-owner.test.mjs](../../tools/db/price-owner.test.mjs) replaces the price from Orders by 47 cents and so finds a second calculation. Adapt it when that function or its built path gets another name. Write such a test only for a key decision.

## A pull request without a feature

From a branch not called `feature/<id>` the CI job `factory` accepts only changes, counted from where the branch left main, to `README.md` in the root and to `docs/*.md` directly in `docs/`: regular files without the right to execute, names of ASCII letters, digits, `_`, `-` and dots that do not come first. Every other path needs a feature, also as the old name of a moved file or as a deleted one: code, tests, `docs/agents/`, `docs/features/`, `docs/addy/`, `AGENTS.md`, `CLAUDE.md`, `ARCHITECTURE.md`, procedures, settings of clients and hooks, `tools/`, `.github/`, `db/`, configuration.

The list is `isProseDoc` in [gates.mjs](../../tools/delivery/gates.mjs) of the base branch, so no pull request widens it. Local hooks do not check it. A `feature/<id>` branch always needs its complete `.features/<id>`.

## Publish and merge

- `origin` is one github.com address for fetch and push, spelled as on GitHub. Git and `gh` must work without prompts (`gh auth status`).
- GitHub runs `.github/workflows/quality.yml` only from the root of the repository. Deeper down `verify` and `factory` never report.
- An interrupted `publish` can be repeated. It never forces and stops at a commit, description or auto-merge that is not yours.
- `ready` wants `verify` and `factory` green for this commit in the newest run of `quality.yml`, with or without branch protection. `merge` merges exactly that commit, but only a rule that branches must be up to date keeps main from moving in the last second.
- `gitea` as target serves only a local test server.

## After main moved

Save local changes, update main and bring it in with `git rebase main` or `git merge main`, with an open pull request only by merge. Resolve conflicts, finish the rebase or commit the merge, then run `pnpm factory rebase <id>`. Until then factory stops with `Main moved into this branch…` and CI with `Base changed…`.

| Stage | Afterwards |
| --- | --- |
| IDEA, REFINE, SPEC and the yes to it | Stay valid. If the new main changes the expected result, revise SPEC like any change of scope |
| PLAN | Stays valid unless main changed a file that this feature changes too, also one you stage later. Then a new review sees both |
| CASES | `red` on the new base, a new review, `slice` from T1 |
| BUILD, REVIEW, PR | Always anew: `prove` and three reviews |

Other conflicts with main show only in `prove` and the reviews of the code.

## Maintain the procedures

A change of how agents work here is no product change. Check `git status` first and preserve unrelated work. A changed rule of a check or hook needs an explicit task, a reason and a regression test. Run `pnpm check:task` and `pnpm test:harness` before you finish and commit only when asked.

Edit only `.agents/skills/<name>/SKILL.md`, with `name` like the folder and `description` on one line each. List a new one in the table of `AGENTS.md`. Run `node tools/skills/sync.mjs` and commit both sets. To remove one delete its row and both folders yourself. A copy in `.cursor/skills/` is not needed. For `docs/addy/` see its [README](../addy/README.md).

## What no result proves

- Who gave a yes, which model worked and in which order files were edited. A write through the shell passes the edit hook.
- How often something happens. Give a frequency only with period, source and the number of cases that could be affected. Without data name the trigger.
- `.starter.json` only restores the first state. Never regenerate it for later changes.
