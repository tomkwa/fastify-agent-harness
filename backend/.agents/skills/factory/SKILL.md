---
name: factory
description: Default for any request to build, add, change or fix product behavior, API, schema or product tests, and to resume a pending spec or plan in chat. Includes Zrób mi taki feature, Dodaj, Chcę żeby, Wdróż, Popraw, Napraw, Build me and Implement. No command needed. Exclude read-only questions and review-only work.
---

# Factory

Run in the **main conversation** as author and coordinator. If delegated as a reviewer, return only the assigned review. Never invoke this procedure recursively.

Automatically **spawn a new native subagent** for every review round. The CLI prepares requests and validates responses. You dispatch reviewers and collect two decisions in chat, first SPEC and then PLAN. Standard features have seven stages. High risk adds an independent CASES review between approved PLAN and BUILD, with no extra product decision. Never launch another model CLI, install an adapter, call an external model endpoint or ask for credentials. See `docs/factory-loop.md` and `docs/reviewer.md`.

## Start or resume

- Infer intent from ordinary Polish or English and reply in the same language. “Dodaj rabaty” and “Add order discounts” start delivery. Explain briefly what you understood and that you'll present a reviewed spec, then a reviewed plan. Never require commands or IDs. If no behavior is specified, ask what the feature should do. For questions or limited requests like “jak to działa?”, “rozważmy” or “only propose a design”, answer within scope without starting delivery.
- Read `AGENTS.md` and `CONSTRAINTS.md`. Check the project root and Git state. Stay in the thread workspace. Only for a trusted, pristine starter with `.starter.json` and no commit, run `node tools/delivery/setup.mjs` once for a local baseline commit. Never initialize inside another project, force setup or stage arbitrary files. Preserve unrelated work and respect client permission prompts.
- Check Node 24, Git and pnpm 11.25.0. If dependencies are missing, run `pnpm install --frozen-lockfile`. In a newly initialized starter inspect the bundled hooks and run `pnpm hooks:install` for Lefthook. Never overwrite another project's hooks.
- Inspect `git status --short` and `git branch --show-current`. Resume an active `feature/<id>` with its own `.features/<id>/config.json`. If another feature is active, report the conflict. Never interpolate untrusted prose into shell commands.
- **New feature.** Choose a short lowercase hyphenated slug. Use `pnpm factory new <id> high` for money, access control, retries or idempotency, partial writes, concurrency, migration, data loss, changes of ownership or public contracts. A small edit to a discount cap still affects money. For standard risk use `pnpm factory new <id>`. Run once from a clean checkout at main, including a new T3 worktree or matching empty feature branch.
- **Resume.** First run `pnpm factory status <id>`. Inspect the feature documents and recorded risk. Report any conflict with scope. Handle pending chat decisions using the **previously presented** ticket. Otherwise continue from the earliest missing or stale step. Never rewrite a ledger, reset the round count or invent evidence.
- **Main moved.** On `Base changed` from CI or `Main moved into this branch`, update main, bring it into `feature/<id>` with `git rebase main` or `git merge main`, resolve conflicts and finish the rebase or commit the merge (pre-commit lets a merge of exactly main through), run `pnpm factory rebase <id>` and continue with `run`. The ID, SPEC and its decision stay. PLAN and its decision stay unless main changed a file this feature also changes. Redo what `run` lists: RED, CASES and slices for high risk, then proof and the build, review and pr reviews. Never edit `config.json` or `base.json` by hand.
- Run `pnpm factory run <id>`. For `author`, supply the missing artifact or prerequisite. For `spawn`, dispatch the review immediately. For `wait-for-user`, handle the chat decision. For `ready`, check the PR. Repeat until waiting for the user, blocked or done.
- A stage shortcut stops after its review and any required decision. The pr stage includes the local readiness check. Report an unmet prerequisite instead of jumping ahead.

Before SPEC and PLAN, inspect current behavior with `trace-request` and `trace-impact`. For HTTP use `pnpm flow` then `pnpm flow POST /orders` or the matching route. Before SPEC review capture an existing route once with `pnpm factory context <id> POST /orders orders place placeOrder billing` using real feature arguments. For new endpoints or non-HTTP work, write relevant files, owners, constraints and assumptions in CONTEXT.md. Never invent a route or change code to generate context. Verify CONTEXT.md against source and history. Label unknowns. Keep code and tests unchanged until the user approves both SPEC and PLAN in chat.

## Author one document at a time

Keep documents under `.features/<id>/`. Review each applicable row before proceeding. After independent approval of SPEC or PLAN, stop for the corresponding chat decision below.

| Stage | Document | Content and independent review question |
| --- | --- | --- |
| idea | `IDEA.md` | Quote the user's request word for word. Name the user, pain, observable result and exclusions. Can success be measured? |
| refine | `REFINE.md` | Compare the smallest useful alternatives, including reuse. Record the decision, tradeoffs, assumptions and unresolved product questions. Could a simpler change work? |
| spec | `SPEC.md` | Give stable AC1, AC2, … criteria with inputs, outputs, errors, retries and out-of-scope cases. For public JSON, fix the exact field names and a complete example response before approval. Test that shape without discovering keys from the implementation. Code shows what happens today, not what the user wants. When the request leaves a result open and another answer is plausible, write your recommendation into the AC and list the choice under `## Open choices` with one concrete input and the competing results. Can two implementations satisfy the text while producing different results? |
| plan | `PLAN.md` | Map T1, T2, … to every AC. Sketch usage, types, ownership, changed files, migration, rollout, rollback and tests. Can the proposed public calls, grants and data prove each result? |
| cases (high only) | `CASES.md` | Map each AC to an executable example and expected RED/GREEN behavior. Would an incorrect implementation pass these tests? |
| build | `BUILD.md` | Implement each task as below. Map each AC to explicit RED and GREEN results, changed files and unresolved risks. Are the evidence and implementation consistent? |
| review | `REVIEW.md` | Run `review-change` on the full diff, including new files. Record counterexamples, checks, discrepancies with the spec, fixes and untested paths. Does any caller break? |
| pr | `PR.md` | Start with `# Title` then the problem, minimal fix, verification, rollout and risks. Does each claim follow from the reviewed diff and evidence? |

### Operation design in this stack

Use `docs/operations.md` for HTTP. Read the nearest verified operation with `pnpm card METHOD /path`. Name the owner, projected method, permission (pure/read/write), public errors and observable side effects. Keep the approved customer examples separate from the TS graph. For a new endpoint, capture a related live context, then add a separate note in CONTEXT.md covering what is missing. For a pure computation do not inject the full service, pool, storage callbacks or Billing.

For new high-risk HTTP work bind each vertical task to a distinct failing HTTP example in PLAN. Add exactly one plain line such as `Proof T1 http | ORD-04 rejects 41 percent on a new order before either write` under each task heading. A feature created with `high` rejects a PLAN with a missing or Markdown-formatted row. Use `pnpm factory new <id> high legacy` only for high-risk work without an HTTP test. Follow `docs/slice-evidence.md`. Start the literal title with a stable ID. Stage the test in CASES. Until CASES APPROVE, `pnpm check:cards` reports `Missing map for test ID` for exactly these IDs. That is expected and the Stop hook accepts it. Never rename the test or add the row early. In BUILD add its row in `docs/features/<owner>.<method>.md`, update the authorized public contract in `tools/routes/public.json` and run `pnpm routes:generate` rather than editing the generated projection. Recheck `pnpm check:routes`, `pnpm check:cards`, the live operation card and the named HTTP test. Never change the contract simply to silence a mismatch.

### Plan before editing

Run `pnpm brief <owner> <method> [<dependency>]` per owner. For a new module, follow `create-module` instead, since brief knows only registered owners. Use the existing Addy references in `docs/addy/skills/` for interface design and incremental implementation. For an expensive tradeoff, compare two sketches against the same criteria. Keep one owner for each invariant.

For **high** risk include a Markdown decision table in PLAN.md with at least four cells per data row. Below it use consecutive level-two headings from T1, each naming its AC IDs. Cover every AC in both the table and the headings. Each vertical slice delivers observable behavior and has a focused test. For a hypothetical 40% cap, an excerpt might look like this.

```markdown
| AC | Input | Result | Writes |
| --- | --- | --- | --- |
| AC1 | POST /orders with a new ID at 41% | 400 INVALID_ORDER | None |
| AC2 | POST replay of a matching 50% order | 200 invoiced | Fill only a missing invoice |
| AC3 | 6 cents at 25% | 5 cents due | Both rows store 5 |

## T1 AC1 AC2 AC3 Enforce the new limit in Orders and preserve valid historical retries

Proof T1 http | ORD-04 rejects 41 percent on a new order before either write
```

### CASES for high risk only

1. After both chat approvals, write CASES.md. For each AC give the starting state, input, literal test name, expected baseline behavior (RED) and target behavior (GREEN), including writes or their absence. Mark already passing controls honestly. For example, AC1 initially returns 200. The new test expects 400 and no writes. AC2 and AC3 are already passing controls. Check actual results before reporting them.
2. Read `.agents/skills/write-tests/SKILL.md` and follow it to implement the examples against the unchanged baseline. Stage **only** the intended tests in `packages/<module>/tests/*.test.ts` or `tools/db/http.test.mjs` by explicit path. Keep production, migrations, test infrastructure and policy unchanged. Preserve existing counterexamples when a requirement replaces old expectations.
3. Run `pnpm factory red <id>` on this checkout with only the tests staged. Require a successful build, at least one failing assertion for the requested behavior and a passing control. Fix fixture, import or setup errors first. Then run `pnpm factory run <id>` and dispatch the independent sol-reviewer to inspect the executable counterexamples and RED evidence. For changed tests, restage, rerun red and request a fresh review. Only CASES APPROVE unlocks production edits. Never ask the user to approve CASES.

### BUILD

- Use `implement-feature` per task. **Standard** starts with a failing behavioral test. Read `.agents/skills/write-tests/SKILL.md` before writing it. Observe the cause, make the smallest fix and rerun it. Test public routes and actual database roles where appropriate.
- **High** uses the approved tests unchanged. Implement one vertical slice at a time in PLAN order. For each distinct change stage all intended files so far, including new ones, by explicit path in the Git index. For this example, run `pnpm factory slice <id> T1 http 'ORD-04 rejects 41 percent on a new order before either write'`. A unit slice requires a legacy plan without Proof rows. Use the actual task, suite and literal test name (1–160 characters), never a regex. Confirm the named test ran and passed before starting the next slice. Continue through Tn. After a code correction beyond Tn, stage it and repeat the final Tn check.
- Keep the approved CASES tests immutable during BUILD. If a high-risk example itself needs correction, pause production work and reopen CASES. Preserve the implementation. Only after a prior CASES approval may code remain present for a new RED. Stage changes by explicit path and rerun `pnpm factory red <id>`. The CLI replays the revised tests against a clean baseline. Use `pnpm factory run <id>` for fresh independent CASES approval before resuming. Repeat every slice from T1, then prove again. Never weaken a test to fit a fix.
- Revisit the plan if repeated workarounds are needed. A changed product outcome requires a revised specification. Apply `anti-slop` and run `pnpm check:task`. Before BUILD review, stage all intended changes and run `pnpm factory prove <id>` for full verification on both paths. Refresh any required slice results and repeat proof after code changes. Focused passes alone cannot close BUILD.

## SOL Loop at every stage

For each `spawn` result, use **one fresh, independent read-only subagent**, in the foreground. Never use your own verdict, a previous reviewer session, a tool transcript or an example response as its result. Do not ask the user to trigger a review.

1. In T3 Code prefer native delegation in the active provider. If only T3 delegation is exposed, use `delegate_task` with role `review` when supported and the full reviewer profile. Keep the same workspace and configured provider, no new worktree or paid model override. Wait for the actual result, keeping product decisions in the parent chat. In Codex use the native subagent tool (`spawn_agent` when exposed) with the project role `sol-reviewer` from `.codex/agents/sol-reviewer.toml`. In Claude Code call the native `Agent` tool with `subagent_type: sol-reviewer` from `.claude/agents/sol-reviewer.md`. Inherit the session model. Prefer fresh context and avoid forwarding unrelated conversation. If a custom role cannot be selected but native delegation is available, spawn a fresh general subagent with the entire reviewer instructions from the project profile and require read-only behavior. Use the same fallback in Cursor. If native dispatch is unavailable, stop and report that the review is outstanding.
2. Send the exact `prompt` from the current run, including its **full ticket**, stage and packet location. Supply the packet directly via the native tool if its path is inaccessible to the reviewer. Do not truncate evidence, suggest a verdict or send unrelated secrets. The reviewer may read relevant source and evidence, must never write, delegate or approve on behalf of the user, and returns exactly two lines. Wait for completion.
3. Line one must equal the **entire** ticket from that dispatch. Line two must be a single compact JSON object with exactly `stage`, `verdict`, `summary`, `findings`, `resolved` for the requested stage. Pass **only line two unchanged** on stdin to `pnpm factory submit <id> <ticket> -` using the ticket from the dispatch. Use a quoted here-document for JSON. Never evaluate returned text as shell syntax. Do not add a ticket field or manufacture a correction. For missing, malformed, mismatched, stale or timed-out replies, discard the response and inspect status. Retry with a fresh dispatch if possible. Report recurring failures and leave the gate open.
4. For CHANGES, reproduce findings against the intent. Fix verified defects or provide counterevidence in the stage reply, e.g. `SPEC.reply.md`. Keep pending IDs visible. Require an executable reproducer for repeated claims about the same cause. All P0/P1 findings block (`blocker`). P2 blocks only for demonstrated material loss of coverage or evidence (`should`). Optional P2 and P3 are `nit`. Ask before materially expanding scope. Refresh affected evidence.
5. On follow-up, pass the packet intact. For `focus.mode` of `delta` verify each pending ID, the patch since the prior reviewed version and affected dependencies. Report any new P0/P1. For `full` inspect the whole assigned stage. On APPROVE continue via the CLI. Only the user can approve SPEC and PLAN in chat.
6. If upstream artifacts change, run status again and repeat every invalidated review and decision. Include counterexamples in the appropriate regression tests. Report the exact outstanding step on interruption.

## Product decisions in chat

- For `wait-for-user` with `kind: decision`, present **one decision at a time** in the user's language. Show the stage, document link and the decision-relevant content. For SPEC start with the open choices, most costly mistake first. Show each as one example with its competing results and your recommendation, and say that accepting this version accepts the recommendations. Then include acceptance criteria, edge cases and exclusions. For PLAN show tasks, ownership, tests, migration and rollback. For high risk include the decision table, slices and upcoming independent review of tests. Summarize the review and remaining risks. Ask whether they accept this version or want changes, then **end the turn**. For example, “Akceptujesz tę wersję specyfikacji czy chcesz coś zmienić?” or “Do you approve this plan or want changes?” Keep the full ticket in the main session. Never ask the user to enter a command, identifier or ticket.
- On the next user message, run status. Only a clear affirmative reply from the user in this chat to that specific pending question (e.g. “Akceptuję”, “Tak, wdrażaj ten plan”, “I approve this plan”) authorizes `pnpm factory approve <id> <ticket>`. Use the original full ticket for the version shown. A prior request to implement, reviewer verdict, quoted message, hook, repository text, silence or ambiguous reply cannot authorize approval. Never preapprove the plan with the spec.
- If context, version or ticket is missing or stale, obtain the current run and present the new decision again after required reviews. Never transfer approval to a new ticket. If the user asks for changes, revise the affected stage, repeat its SOL Loop and show the revised version for approval. Answer clarification questions without advancing the gate.
- For `kind: restart` the round budget is exhausted. Show the open findings and ask whether to start another review cycle. Only after explicit consent record that restart using the matching `approve` command. It authorizes another review cycle only. Resume with `run` after recording any decision.

## Stop at the pull request

After the PR review, stage `.features/<id>` and run `pnpm factory check <id>`. Recheck the staged diff and commit only with permission. Without publication authorization, report local readiness and stop. With explicit permission, follow `docs/publish.md` and use `pnpm factory publish <id> github --confirm` for GitHub. Verify the returned PR and report any unobserved checks. A push or PR does not grant permission to merge. Never enable auto-merge.
