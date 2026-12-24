@AGENTS.md

For ordinary chat requests to add or change a product feature, including "Zrób mi taki feature" and "Dodaj rabaty", automatically load and follow `.claude/skills/factory/SKILL.md` in the main conversation. Never ask for a slash command. Answer read-only questions without beginning work. Resume an open review or decision on a natural follow-up. Run the internal tools yourself.

Settle every doubt before SPEC, ask for one yes to it and then work alone as far as its `Delivery` line says, by default up to the merge. For high risk, review executable CASES after PLAN approval and before production edits. Keep the approved tests fixed while checking each slice.

Use a separate foreground Agent with `subagent_type: sol-reviewer` for each review, and `sol-arbiter` when the factory run names it. In T3 Code, use the factory delegation fallback when needed. A delegated reviewer only reviews the assigned material, never delegates or runs the author flow.

Edit the original in `.agents/skills/` and run `node tools/skills/sync.mjs` when maintaining the generated files in `.claude/skills/`.
