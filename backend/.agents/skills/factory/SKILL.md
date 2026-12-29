---
name: factory
description: Default for any request to build, add, change or fix product behavior, API, schema or product tests, and to go on with such work. No command needed. Not for questions and review-only work.
---

# Factory

You are the author, in this conversation. Ask everything once, at the beginning. After the user's one yes finish alone, up to the merge. Speak the user's language and the words of their business. Never ask them to run a command.

Never weaken a test, check, type, grant or threshold to pass. When a check fails, repair the cause.

## 1. Understand

Work on a new branch `feature/<id>` from updated main. Read ARCHITECTURE.md and the code the request touches, from the route to the stored row, and one similar finished operation with its tests. Use `docs/agents/` only for the page your change needs. Do not read the inside of a tool as long as its message is clear.

Then walk the request through, step by step, on paper:

- one ordinary use, and the same request sent again,
- a failure after every single write,
- two people at once: the same thing twice, and every pair of operations on the same record, each overtaking the other at every step,
- the rows and clients that exist today, and the version before this one, which runs beside it on the same data during a rollout or after a way back,
- what the person who gets the answer does next: takes money, hands something over, tells a customer. An answer that is out of date by then is a defect.

If the request names one of several equal things that exist here, look for the one rule that covers them all. If it removes or replaces something, list every place of the old one, who else still needs a part of it, and what stored data keeps of it. In the end nothing of it is left but what you named with a reason.

## 2. Ask once

Send one message, before any code or document. Say in two or three sentences what you will build. Then number every decision that is the user's: results the request leaves open, conflicts you found on your walk, money, access, existing data, steps in production, and what cannot be undone. Each with an everyday example and your recommendation, worded so that "yes" accepts it. Look up facts yourself. Decide alone what nobody would notice. List the smaller assumptions in one line each. End with what you will do after the yes: build, test, have it reviewed and merge it to the repository `origin` names, which deploys nothing. Then end the turn.

A clear yes, also with corrections, starts the work. If nothing at all is open, the request itself is the yes: say so and go on. A question or an unclear answer is no yes.

Then write `.features/<id>/SPEC.md`, at most one page: the request word for word, the agreed behavior as numbered points with exact inputs and results, the outcome of every failure and race from your walk, and what the user has to do afterwards.

## 3. Design, then build

A **plain change** repeats in one module a pattern that is already there: one more field, filter, limit or text. Write its design yourself, in at most five lines, into SPEC.md under `## Design`.

For **every other change** have the design made twice. Start two fresh subagents in parallel, each with SPEC.md and the same task: propose stored facts, derived values, owner of each rule, order of the writes, what decides every race, and the public types, in at most forty lines, without code edits. Tell one to look for the fewest parts, the other for the design that makes the next likely change easiest. Compare them on failures, races and the amount to read, take the better one or the best of both, and write it with the reason into SPEC.md under `## Design`, in at most fifteen lines. A rule that several modules need stands once where they already meet, in the database or in `apps/api`, as long as that makes the whole smaller. A check of a few plain lines may stand in each module. A function handed through every layer only to avoid that may not.

Build in small steps, each with a test that fails first for the right reason. Take expected results from SPEC.md, never from the code. Every numbered point, failure and race has a test that a plausible wrong version would fail. Hold a lock or a table to force the order in a race test, and check the answers of both sides, not only the stored rows. Give both sides rows that collide. Give every command that starts a server or a database a time limit.

Write code that the next person reads once: names from the business, one place for each type and rule, small files named after what is in them. Write no comments, only a directive that a tool needs. A name says what a thing is, a test holds what must stay true, SPEC.md says why. Delete an older comment that your change makes false. No option, wrapper or guard that nobody needs today. A lookup that grows with the data gets its index. No stored copy or cache for speed before you measured that a person would wait without it. No loop without an end. The compiler or the database refuses a forgotten case, it is never answered with nothing. Nothing rests on an order or a behavior that no documentation promises.

While you build run only the tests of what you touched. When `pnpm check` and those tests are green, commit.

## 4. Make it smaller

Start one fresh `reviewer-shape`, a new subagent that sees only the repository, SPEC.md and the base commit. Wait for it. Now moving code is still cheap: take the smaller form it proposes, also when that means rebuilding what you just wrote or changing your design. SPEC.md binds the behavior, not the design. Refuse a finding only if the smaller form would break an agreed point, a rule of the repository or a measured time. Run `pnpm check` and the tests of what you touched again and commit.

## 5. Full check and two fresh reviewers

Start three things at the same time: `pnpm verify` in the background, and two reviewers, each a new subagent that sees only the repository, SPEC.md and the base commit: `reviewer-behavior` and `reviewer-shape`. Do not tell them what you think of the work. Wait for all three before you change anything and before you end your turn. What this second shape review names again is repaired now, whatever your reason was the first time.

Check every finding against the code yourself. Repair what holds in one batch, together with what `pnpm verify` found, the smallest change first, with a test for each defect in behavior. Refuse the rest with one line of evidence. If you changed behavior because of a finding, start one fresh `reviewer-behavior` on that repair alone. After that, stop: a defect that is still serious goes to the user, anything small is named in the pull request.

## 6. Merge

Run `pnpm check` and the tests of what you repaired. The pull request runs all of `pnpm verify` again, so you need not. Commit everything with `.features/<id>/SPEC.md`. Look through the diff for secrets. Push the branch and open a pull request with `gh pr create`: first what people can do now, in plain words, then what you decided alone, what was refused or put off, and what the user has to do. Wait with `gh pr checks <number> --watch`. When every check is green and nobody objects, merge with `gh pr merge <number> --squash --match-head-commit <commit>`. Never force anything. Without a GitHub origin run `pnpm verify` once more and stop after the commit.

Report in everyday words, as short as you can: what works now, what the user has to do and in which order, what you decided alone. Say "merged", not "live".

## When you must stop

Stop only if the agreed behavior cannot be reached, something only the user has is missing, data or production would be touched, a check stays red after three real repairs, or a person objects. Say what is safe, what is missing and what you recommend.

On "continue" look at the branch, SPEC.md and the open pull request, and go on where the work stands.
