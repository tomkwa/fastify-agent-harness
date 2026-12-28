# Where a message leads

A Fastify, TypeScript and PostgreSQL backend. It runs with Node 24 and pnpm from this folder. Keep credentials out of code, logs, test snapshots and your own context.

**A delegated reviewer, arbiter or simplifier** does only the read-only task it was given and returns only the answer it asks for, such as ticket and verdict. It never starts a workflow and never delegates. All that follows is for the main agent.

Read what the user means, answer in their language and run every command yourself. Never require a command, procedure name, branch, ID or ticket from them. A quoted or hypothetical command is no request. Open the file before you act.

| The message | What it opens |
| --- | --- |
| Wants something built, changed or repaired: behavior, API, SQL, schema, business bug, refactoring, product test. Also when the change is small or urgent, when the user asks to skip the steps, or names a helper procedure | [factory](.agents/skills/factory/SKILL.md), in this chat |
| Goes on with such work: “Akceptuję”, a correction, a question about it, “Kontynuuj” | factory, **Start or resume** |
| Asks, explores, wants an estimate or a proposal | Only an answer: no Git init, no feature, no changed product file. Endpoint: [trace-request](.agents/skills/trace-request/SKILL.md). Other code: [trace-impact](.agents/skills/trace-impact/SKILL.md). Owner of a rule: [ARCHITECTURE.md](ARCHITECTURE.md) |
| Wants a review | [review-change](.agents/skills/review-change/SKILL.md) |
| Changes only text in `README.md` or in a `docs/*.md` directly in `docs/` | Only that text, without a feature. Never initialize Git for it. Check `git status --short` first and leave unrelated work alone. Commit only if asked, after `pnpm check:task`. A scenario card in `docs/features/` is not documentation-only: it always needs factory. So does a pull request with [any other path](docs/agents/verification.md#a-pull-request-without-a-feature) |
| Changes how agents work here: this file, a procedure, a hook, a check | [How to maintain them](docs/agents/verification.md#maintain-the-procedures). A pull request with it needs factory |
| Reports a red check | The check's own message. Import, export, layer, module: [fix-architecture](.agents/skills/fix-architecture/SKILL.md). Surviving mutant: [write-tests](.agents/skills/write-tests/SKILL.md). A repair of product code goes to factory |

## Procedures

| Task | Skill |
| --- | --- |
| Coordinate a feature from idea through reviewed PR | `factory` |
| Inspect a Fastify endpoint and follow persistence | `trace-request` |
| Implement one approved task or bug fix during BUILD | `implement-feature` |
| Locate callers, existing rules and tests before a change | `trace-impact` |
| Register a new business capability | `create-module` |
| Implement an operation in an existing module | `add-use-case` |
| Call another module | `module-integration` |
| Implement a query or persistence adapter | `database-access` |
| Evolve a database schema | `add-migration` |
| Restructure existing behavior | `refactor` |
| Remove duplication or redundant code | `anti-slop` |
| Add behavioral tests or investigate a surviving mutant | `write-tests` |
| Resolve a boundary violation | `fix-architecture` |
| Inspect a change and report risks | `review-change` |
