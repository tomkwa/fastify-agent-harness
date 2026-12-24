// Optional, worktree-local cache for the next reviewer. The authoritative patch stays in the packet.
import { existsSync } from 'node:fs';
import { digest } from './protocol.mjs';
import { codeArgs, git, readJSON, save, split } from './repository.mjs';

export function remember(path, request, event) {
  // After an arbiter the next reviewer still compares with what the last reviewer saw.
  if (request.header.kind === 'arbiter') {
    const saved = readJSON(path);
    if (saved.receipt === request.previous.hash) {
      save(path, { ...saved, receipt: digest(event) });
    }
    return;
  }
  const { documents } = request.payload;
  const revision = request.payload.files ? git('write-tree').trim() : null;
  save(path, { receipt: digest(event), documents, revision });
}

export function focusFor(path, request) {
  const full = {
    mode: 'full',
    reason: 'First review or missing local comparison. Inspect the complete packet.',
  };
  if (!request.previous || !existsSync(path)) {
    return full;
  }
  try {
    const saved = readJSON(path);
    if (saved.receipt !== request.previous.hash) {
      return full;
    }
    const { documents } = request.payload;
    const names = new Set([...Object.keys(saved.documents), ...Object.keys(documents)]);
    const changed = [...names].filter((n) => documents[n] !== saved.documents[n]);
    const removed = changed.filter((n) => !(n in documents));
    const priorText = Object.fromEntries(changed.map((n) => [n, saved.documents[n] ?? null]));
    const upstream = new Set(['IDEA.md', 'REFINE.md', 'SPEC.md', 'PLAN.md', 'CONTEXT.md']);
    const scope = changed.some((n) => upstream.has(n) && n !== request.stage.toUpperCase() + '.md');
    let delta = '';
    let files = [];
    if (request.payload.files) {
      if (!/^[a-f0-9]{40,64}$/.test(saved.revision)) {
        return full;
      }
      const args = [
        'diff',
        '--cached',
        '--no-ext-diff',
        '--no-textconv',
        '--no-color',
        '--no-renames',
        saved.revision,
      ];
      const paths =
        request.stage === 'cases'
          ? ['--', ':(glob)packages/*/tests/**/*.test.ts', 'tools/db/http.test.mjs']
          : codeArgs;
      files = split(git(...args, '--name-only', '-z', ...paths));
      removed.push(...split(git(...args, '--diff-filter=D', '--name-only', '-z', ...paths)));
      delta = git(...args, ...paths, ':(exclude)tools/graph/starter/graph.json');
    }
    const reopen =
      scope ||
      files.some((path) =>
        /^(?:db\/|tools\/architecture\/|\.github\/|packages\/[^/]+\/src\/(?:contracts\/|index\.ts$))/.test(
          path,
        ),
      );
    if (delta.length > 360_000) {
      return full;
    }
    return {
      mode: reopen ? 'full' : 'delta',
      reason: reopen
        ? 'Upstream scope, public contract, SQL or policy changed. Recheck all affected paths.'
        : 'Verify open findings and changed lines, then inspect effects on callers, tests and persistence. Always flag new P0 or P1.',
      changed: [...changed, ...files],
      removed,
      priorText,
      delta,
    };
  } catch {
    return full;
  }
}
