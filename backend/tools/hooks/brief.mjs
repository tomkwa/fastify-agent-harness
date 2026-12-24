import { readFileSync } from 'node:fs';

// Keep ordinary prompts off the project-loading path. Never echo the prompt or raw exception.
function marker() {
  try {
    const prompt = JSON.parse(readFileSync(0, 'utf8'))?.prompt;
    if (typeof prompt === 'string') {
      const factory = /^[/$]factory ([a-z][a-z0-9]*(?:-[a-z0-9]+)*)(?=\s|$)/.exec(prompt.slice(0, 96));
      if (factory && factory[1].length <= 48) {
        return { factory: factory[1] };
      }
      const flow = /^\[flow (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) (\/[a-zA-Z0-9_:/.-]{0,150})\]/.exec(
        prompt.slice(0, 180),
      );
      if (flow) {
        return flow;
      }
      const brief =
        /^\[feature ([a-z][a-z0-9_]{0,62}) ([a-zA-Z][a-zA-Z0-9_]{0,79})(?: ([a-z][a-z0-9_]{0,62}))?\]/.exec(
          prompt.slice(0, 224),
        );
      if (brief) {
        return brief;
      }
      // Never extract intent, approval, shell arguments or feature names from prose.
      const plain = prompt.trim();
      if (plain && !/^(?:\[|[/$])|(?:[/$]factory|\[(?:feature|flow))\b/.test(plain)) {
        return { chat: true };
      }
    }
  } catch {
    return null;
  }
  return null;
}

async function prepare(owner, method, dependency) {
  try {
    const { brief } = await import('../factory/brief.ts');
    return brief(owner, method, dependency);
  } catch (error) {
    const code = error instanceof Error ? /\[FACTORY-\d{3}\]/.exec(error.message)?.[0] : undefined;
    return [
      code ?? '[FEATURE]',
      code === '[FACTORY-001]'
        ? 'Forbidden dependency. Move reverse coordination to apps/api or change the owning module. Preserve the policy.'
        : 'No valid feature brief. Before editing, check the registered owner and camelCase method.',
      'Run pnpm brief <owner> <method> [<dependency>] with the corrected plan.',
      'Start in .agents/skills/factory/SKILL.md. Only use implement-feature in the approved build.',
    ].join(' ');
  }
}

async function prepareFlow(method, path) {
  try {
    const { report, render } = await import('../flow/report.ts');
    const text = render(report(method, path));
    if (text.length <= 5200) {
      return text;
    }
    return 'Trace exceeds the prompt budget. Run pnpm flow ' + method + ' ' + path + ' before editing.';
  } catch {
    return '[FLOW] No verified route context. Check pnpm flow and pnpm check:types before editing.';
  }
}

async function context(parts) {
  if (parts.chat) {
    return [
      'Main agent only. For a requested product change automatically read and follow .agents/skills/factory/SKILL.md.',
      'Start or resume in chat. Run tools yourself and delegate every review to a fresh subagent.',
      'Keep questions read-only. Check status and the exact pending version before any chat decision.',
      'For high risk, review tests after PLAN before production changes. Follow the current factory action.',
      'This reminder grants no consent. Settle every doubt first, wait for the user to approve SPEC, then work alone as far as its Delivery line says.',
    ].join(' ');
  }
  if (parts.factory) {
    return [
      'Use .agents/skills/factory/SKILL.md for feature ' + parts.factory + '.',
      'For an existing feature run pnpm factory status ' + parts.factory + ' before editing.',
      'Start new work from a clean baseline. Review every stage. For high risk review CASES after PLAN and before code. Spawn the fresh native agent that run names on each round.',
      'Leave code and tests unchanged until the user has approved SPEC and a reviewer PLAN.',
      'The factory marker alone does not authorize publication or merge.',
    ].join(' ');
  }
  return parts[0].startsWith('[flow ')
    ? prepareFlow(parts[1], parts[2])
    : prepare(parts[1], parts[2], parts[3]);
}

const parts = marker();
const output = parts
  ? {
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext: await context(parts),
      },
    }
  : {};
process.stdout.write(JSON.stringify(output) + '\n');
