# High risk and evidence per slice

What a change affects decides, not its size: one discount limit touches invoices and retries. `pnpm factory new <id> high` wants an HTTP proof for every task. For work without an HTTP test start with `pnpm factory new <id> high legacy`.

## Plan

```markdown
| AC | Before and input | Result | Writes |
| --- | --- | --- | --- |
| AC1 | 101 cents, 50% | 200 and 51 cents | none |
| AC2 | discount 51% | 400 | none |

## T1 AC1 Quote the price

Proof T1 http | QTE-01 returns 51 cents without writes

## T2 AC2 Refuse a wrong discount

Proof T2 http | QTE-02 rejects a discount above 50 percent
```

- Each AC stands in a data row with at least four cells and in a heading. The headings run from `## T1` without a gap. One task may cover several ACs and goes through every layer it needs to a result that can be checked. Add the owner of the rule, call sites, files, tests, effect on data, rollout and way back.
- Each task is a change of its own. If one change brings two cases, put both ACs into one heading, choose one case as its proof and keep tests for all ACs.
- Each heading has exactly one plain line `Proof Tn http | title`, without quotes or Markdown. The title is the literal test title, used once, at most 160 characters, and starts with a stable ID that is still free (`QTE-01` and `QTE-02` are taken).
- `legacy`, and a feature begun before proof lines existed, also takes a unit test: `pnpm factory slice <id> T1 unit '<title>'`. Its first `Proof` line makes one required for every task.

## Cases

1. After the review of PLAN add the tests, for example `await t.test('QTE-01 returns 51 cents without writes', …)` inside the main test of `tools/db/http.test.mjs`. Leave production code, migrations, test tools and project rules alone. Keep sensitive data out of test names and documents.
2. Stage only the test files by explicit path and run `pnpm factory red <id>`. It builds and runs the unit and HTTP tests on the old code. It wants a passing control, a failed assertion and, for every proof title, exactly one failed HTTP assertion. Repair a failed install, database start or compilation first. Extra regression checks may pass at once.
3. Compare the real failures with CASES.md. `red.json` keeps only short names, the full message is in the test output.
4. Go on with `pnpm factory run <id>`. Only APPROVE for this version of CASES opens BUILD. The row of a new ID on its card belongs to BUILD, so until then `pnpm check:cards` misses it. During this review the Stop hook accepts exactly the recorded RED and missing rows of proof titles, not of other new IDs. Never change a test to silence it.

## Slices

Work in the order of PLAN. Stage everything intended so far, new files too, and run `pnpm factory slice <id> T1 http 'QTE-01 returns 51 cents without writes'` with the full title. For a nested `t.test` name the inner test, its group proves nothing. Look which test really passed before the next task. A green slice does not mean that every AC is met.

After the last task run `pnpm check:task`, write the real RED and GREEN of each AC, files and limits into BUILD.md, stage, and run `pnpm factory prove <id>`.

| Changed | Repeat |
| --- | --- |
| Code after the last task | Stage it, check the behavior it touches, `slice` of the last task, `prove`, the reviews |
| Tests given to CASES | Stop building. Stage the tests, `red`, CASES review by `run`, then `slice` from T1, `prove`, the later reviews |
| Main | [After main moved](verification.md#after-main-moved) |
| The promised result or the scope of PLAN | Back to that document. `pnpm factory status <id>` names the first missing step |

When tests change after CASES was approved, keep the code: `red` then measures them on the old code in a temporary folder and needs pnpm with the packages from cache or registry. Unchanged SPEC and PLAN stay approved.

## A new module

A unit test of a package that does not exist yet cannot compile on the old code, so `red` refuses it. Show the behavior in `tools/db/http.test.mjs`, through the new route or an existing route that will use the module. The package needs a route of its own or a unit test file, another module's route is not enough. Write the unit tests of its rules in BUILD with its code, without `red` or a return to CASES: `pnpm check:survivors` refuses a package without them. This holds only for a package that main did not have when CASES was first approved. Tests of other packages and HTTP tests stay locked.

## Limits

If the missing behavior can be shown only by changing infrastructure or a tool outside these files, report the obstacle. Never pass off a setup error as the failed assertion and never lower the risk instead.
