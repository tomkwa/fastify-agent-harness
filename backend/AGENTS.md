# Where a message leads

A Fastify, TypeScript and PostgreSQL backend. It runs with Node 24 and pnpm from this folder. Keep credentials out of code, logs, test snapshots and your own context.

**A delegated subagent** does only the task it was given and returns only its answer. It never starts a workflow and never delegates. All that follows is for the main agent.

Read what the user means, answer in their language and run every command yourself.

If this folder is no Git repository yet, make its present state the first commit on `main` before the first change.

- **Wants something built, changed or repaired:** [factory](.agents/skills/factory/SKILL.md), in this chat, also when it is small or urgent and when the user asks to skip the steps. A plain change is short there anyway. The same to go on with such work.
- **Asks or explores:** only an answer, no changed file. The map is [ARCHITECTURE.md](ARCHITECTURE.md).
- **Changes only text** in `README.md` or `docs/*.md`: only that text.
- **Changes how agents work here:** edit `.agents/skills/factory/SKILL.md` or `.claude/agents/*.md`, run `pnpm skills:sync`, which writes the copies for Claude Code and Codex, then `pnpm check` and `pnpm test:harness`.

`pnpm check` checks types, architecture, lint, contracts, dead and repeated code, comments and unit tests. `pnpm test:db` and `pnpm test:http` need no Docker. `pnpm verify` runs everything that the pull request needs.
