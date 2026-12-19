import { readFileSync } from 'node:fs';

// Keep ordinary prompts off the project-loading path. Never echo the prompt or raw exception.
function marker() {
  try {
    const prompt = JSON.parse(readFileSync(0, 'utf8'))?.prompt;
    if (typeof prompt === 'string') {
      const flow = /^\[flow (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) (\/[a-zA-Z0-9_:/.-]{0,150})\]/.exec(
        prompt.slice(0, 180),
      );
      if (flow) {
        return flow;
      }
      return /^\[feature ([a-z][a-z0-9_]{0,62}) ([a-zA-Z][a-zA-Z0-9_]{0,79})(?: ([a-z][a-z0-9_]{0,62}))?\]/.exec(
        prompt.slice(0, 224),
      );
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
      'Follow .agents/skills/implement-feature/SKILL.md.',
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
const parts = marker();
const output = parts
  ? {
      hookSpecificOutput: {
        hookEventName: 'UserPromptSubmit',
        additionalContext: parts[0].startsWith('[flow ')
          ? await prepareFlow(parts[1], parts[2])
          : await prepare(parts[1], parts[2], parts[3]),
      },
    }
  : {};
process.stdout.write(JSON.stringify(output) + '\n');
