import { existsSync } from 'node:fs';
import { digest, ensure, inspectAnswer, stages, stagesFor, verifyEvent } from './protocol.mjs';
import { ancestor, configOf, file, git, mergingMain, readJSON, save, split, codeArgs, tree } from './repository.mjs';
import { caseEvidence, sliceEvidence, tasksFor } from './evidence.mjs';

export { configOf, file, git, mergingMain, readJSON, save, tree };

const tips = {
  idea: 'Who needs this? Define an observable outcome and non-goals.',
  refine: 'Compare the smallest viable options. List assumptions, product choices and exclusions.',
  spec: 'Write AC1 etc. Challenge ambiguity with concrete inputs, failure and retry outcomes.',
  plan: 'Map T1 etc to all ACs. Check owners and callers with flow, impact and brief. Show migration, tests and rollback.',
  cases:
    'Review the test diff and actual RED. Try one wrong implementation that would satisfy the tests but break the table. Include data after failure or retry. Avoid demands for redundant variants.',
  build:
    'Show RED and GREEN for each AC, executed checks and limits. Inspect actual changes against the plan.',
  review:
    'Read the diff. Find concrete regressions, missing safeguards and unnecessary code. Demand a reproduction.',
  pr: 'Use # Title, then problem, verification, rollout and risks. Check statements against evidence. No merge.',
};

function context(config, stage, parent, events, target, kind, link) {
  const last = events.at(-1);
  const review = [...events].reverse().find((e) => e.header.role === 'reviewer');
  const pending = review?.answer.findings.filter((f) => f.severity !== 'nit').map((f) => f.id) ?? [];
  const count =
    last?.header.kind === 'restart' || review?.answer.verdict !== 'CHANGES' ? 0 : review.header.round;
  const previous = last ? { hash: digest(last), answer: review?.answer } : null;
  const header = {
    ...config,
    stage,
    kind,
    role: kind === 'review' ? 'reviewer' : 'product',
    parent,
    link,
    target,
    previous: digest(previous),
    round: count + 1,
    pending: kind === 'review' ? pending : [],
  };
  return { header, previous };
}

// Recompute state from receipts. There is no mutable "approved" flag.
function history(events, config) {
  ensure(Array.isArray(events) && events.length <= 200, 'Invalid review history.');
  const path = stagesFor(config.risk);
  const byStage = new Map();
  for (const s of path) {
    byStage.set(s, []);
  }
  const cap = config.risk === 'high' ? 5 : 3;
  let parent = digest(config);
  for (const event of events) {
    verifyEvent(event);
    const { header: h, answer } = event;
    ensure(path.includes(h.stage), 'Unknown stage.');
    const list = byStage.get(h.stage);
    const last = list.at(-1);
    const prior = byStage.get(path[path.indexOf(h.stage) - 1])?.at(-1);
    const anchor = h.kind === 'review' ? digest(prior ?? config) : digest(last ?? config);
    const { header } = context(config, h.stage, anchor, list, h.target, h.kind, parent);
    ensure(digest(header) === digest(h), 'History changed. Restore the recorded rounds.');
    inspectAnswer(answer, h.stage, h.pending);
    if (h.kind === 'review') {
      const priorReview = [...list].reverse().find((row) => row.header.kind === 'review');
      for (const id of h.pending) {
        const old = priorReview.answer.findings.find((f) => f.id === id);
        const current = answer.findings.find((f) => f.id === id);
        if (current && old.severity === 'blocker') {
          ensure(
            current.severity === 'blocker',
            'Resolve or retain an open blocker. Downgrades are not allowed.',
          );
        }
      }
      ensure(h.round <= cap, 'SOL round budget exceeded.');
    } else {
      ensure(
        answer.verdict === 'APPROVE' &&
          !answer.findings.length &&
          last?.header.kind === 'review' &&
          (h.kind === 'restart' || (last.header.target === h.target && digest(last) === parent)),
        'Invalid checkpoint.',
      );
      ensure(
        h.kind === 'restart'
          ? last.answer.verdict === 'CHANGES' && last.header.round === cap
          : h.kind === 'decision' && last.answer.verdict === 'APPROVE' && ['spec', 'plan'].includes(h.stage),
        'Unexpected product decision.',
      );
    }
    list.push(event);
    parent = digest(event);
  }
  return { byStage, cap };
}
// Deterministic patches regardless of the user's Git diff settings.
const diffOptions = [
  '-c',
  'core.quotePath=true',
  '-c',
  'diff.orderFile=/dev/null',
  'diff',
  '--src-prefix=a/',
  '--dst-prefix=b/',
  '--inter-hunk-context=0',
  '--no-ext-diff',
  '--no-textconv',
  '--no-renames',
  '--no-color',
  '--diff-algorithm=myers',
  '--no-indent-heuristic',
  '--full-index',
  '-U3',
];
const approved = (event) => event?.answer.verdict === 'APPROVE' && event.header.kind !== 'restart';
const heading = (stage) => stage.toUpperCase() + '.md';

function snapshot(folder, stage, documents, config, parent, prior, start) {
  if (stage === 'build' && config.risk === 'high') {
    const ready = sliceEvidence(folder, config, documents, parent, stage);
    if (ready.todo) {
      return ready;
    }
  }
  const name = heading(stage);
  const path = folder + '/' + name;
  if (!existsSync(path)) {
    // Name the file here: agents open what the next step names, not what a skill mentions earlier.
    const tests = stage === 'cases' || (stage === 'build' && config.risk === 'standard');
    return { todo: (tests ? 'Before the first test read .agents/skills/write-tests/SKILL.md. Write ' : 'Write ') + path };
  }
  const doc = file(path, 60_000);
  if (!doc.trim()) {
    return { todo: 'Fill ' + path };
  }
  if (stage === 'spec') {
    if (existsSync(folder + '/CONTEXT.md')) {
      documents['CONTEXT.md'] = file(folder + '/CONTEXT.md', 60_000);
    }
    ensure(/\bAC1\b/.test(doc), 'Number the acceptance criteria AC1, AC2, …');
  }
  if (['plan', 'cases', 'build'].includes(stage)) {
    const ids = new Set(documents['SPEC.md'].match(/\bAC[1-9]\d*\b/g));
    for (const id of doc.match(/\bAC[1-9]\d*\b/g) ?? []) {
      ids.delete(id);
    }
    ensure(!ids.size, 'Missing acceptance references in ' + name + ' ' + [...ids].join(', '));
    ensure(
      stage === 'plan' ? /\bT1\b/.test(doc) : /\bRED\b/i.test(doc) && /\bGREEN\b/i.test(doc),
      'Use numbered tasks T1 etc in PLAN, and RED/GREEN evidence in BUILD.',
    );
  }
  if (stage === 'pr') {
    ensure(/^# [^\r\n]{1,200}\r?\n\s*\S/.test(doc), 'PR.md requires # Title and a nonempty body.');
  }
  if (stage === 'plan' && config.risk === 'high') {
    tasksFor(doc, documents['SPEC.md'], config.evidence);
  }
  documents[name] = doc;
  const reply = stage.toUpperCase() + '.reply.md';
  if (existsSync(folder + '/' + reply)) {
    documents[reply] = file(folder + '/' + reply);
  }
  const payload = { documents: { ...documents }, brief: tips[stage] };
  if (stage === 'plan' && config.risk === 'high') {
    payload.brief +=
      ' Check the decision table, contract ownership and vertical slices. Require a distinguishing example for each materially different outcome.';
  }
  if (stage === 'plan' && config.base !== start) {
    // Main moved under the plan. A file that main and this feature both change reopens the plan.
    const theirs = new Set(split(git('diff', '--no-renames', '--name-only', '-z', start, config.base, ...codeArgs)));
    const files = split(git('diff', '--cached', '--no-renames', '--name-only', '-z', config.base, ...codeArgs))
      .filter((path) => theirs.has(path));
    if (files.length) {
      const diff = git(...diffOptions, start, config.base, '--', ...files.map((path) => ':(literal)' + path));
      ensure(diff.length <= 360_000, 'Patch exceeds review budget. Split this work.');
      payload.main = { since: start, files, diff };
      payload.brief +=
        ' Main changed files this feature also changes (payload.main). Check that the plan still holds on the current main.';
    }
  }
  if (stage === 'cases') {
    const evidence = caseEvidence(folder, config, parent, prior);
    if (evidence.todo) {
      return evidence;
    }
    Object.assign(payload, evidence);
  }
  if (stages.indexOf(stage) >= 4) {
    if (config.risk === 'high') {
      payload.slices = readJSON(folder + '/slices.json').slices;
    }
    const proof = folder + '/proof.json';
    if (!existsSync(proof)) {
      return { todo: 'Run pnpm factory prove ' + config.id };
    }
    payload.proof = readJSON(proof);
    if (
      payload.proof.tree !== tree() ||
      payload.proof.base !== config.base ||
      payload.proof.command !== 'pnpm verify' ||
      payload.proof.exit !== 0
    ) {
      return { todo: 'Stale proof. Run pnpm factory prove ' + config.id };
    }
    // Bind the proof to the complete staged tree. Omit only the generated Graphify index from the LLM patch.
    const options = [...diffOptions, '--cached', config.base];
    payload.files = split(git(...options, '--name-only', '-z', ...codeArgs));
    ensure(payload.files.length, 'Implementation diff is empty.');
    payload.diff = git(...options, ...codeArgs, ':(exclude)tools/graph/starter/graph.json');
    ensure(payload.diff.length <= 360_000, 'Patch exceeds review budget. Split this work.');
  }
  return { payload };
}
export function state(id, designOnly = false) {
  const { folder, config, root } = configOf(id);
  const log = folder + '/ledger.json';
  const events = existsSync(log) ? readJSON(log) : [];
  const { byStage, cap } = history(events, root);
  let parent = digest(root);
  const documents = {};
  const passed = [];
  for (const stage of stagesFor(config.risk)) {
    const base = { id, stage, passed, tip: tips[stage], cap };
    if ((designOnly && stage === 'build') || (designOnly === 'plan' && stage === 'cases')) {
      return { ...base, parent };
    }
    const { payload, todo } = snapshot(
      folder,
      stage,
      documents,
      config,
      parent,
      byStage.get(stage).some(approved),
      root.base,
    );
    if (todo) {
      return { ...base, todo };
    }
    const target = digest(payload);
    const records = byStage.get(stage);
    const last = records.at(-1);
    const match = last?.header.target === target && last.header.parent === parent;
    const human = ['spec', 'plan'].includes(stage);
    const decision = human && approved(last) && last.header.kind === 'review' && match;
    // A prior reviewer may have a correction, a human checkpoint, or a full budget.
    const decisionMatches =
      human &&
      last?.header.kind === 'decision' &&
      last.header.target === target &&
      records.at(-2)?.header.parent === parent;
    if (decisionMatches || (!human && approved(last) && match)) {
      parent = digest(last);
      passed.push(stage);
      continue;
    }
    const restart =
      last?.header.kind === 'review' && last.answer.verdict === 'CHANGES' && last.header.round === cap;
    const kind = restart ? 'restart' : decision ? 'decision' : 'review';
    const bind = restart || decision ? digest(last) : parent;
    const request = context(root, stage, bind, records, target, kind, digest(events.at(-1) ?? root));
    const unchanged = match && last.answer.verdict === 'CHANGES' && !restart;
    if (unchanged) {
      return {
        ...base,
        todo: 'Resolve the findings or give evidence in ' + stage.toUpperCase() + '.reply.md',
        findings: last.answer.findings,
      };
    }
    return {
      ...base,
      todo: kind,
      round: request.header.round,
      pending: request.header.pending,
      request: { stage, ...request, payload },
    };
  }
  return { id, stage: 'ready', passed, todo: 'check', head: parent };
}

// The step the hooks name: the pending review or decision, otherwise the first missing artifact.
export const nextStep = (status) =>
  status.request
    ? 'pnpm factory run ' + status.id + ' (' + status.stage + ' ' + status.todo + ')'
    : status.todo.replace(/\.$/, '');

export function accept(id, event) {
  const current = state(id);
  ensure(
    current.request && digest(current.request.header) === digest(event?.header),
    'Stale or unexpected verdict. Run status and request again.',
  );
  const { folder, root } = configOf(id);
  const log = folder + '/ledger.json';
  const events = existsSync(log) ? readJSON(log) : [];
  history([...events, event], root);
  save(log, [...events, event]);
}

export function complete(id, expectedBase) {
  const { folder, config } = configOf(id);
  ensure(
    !expectedBase || config.base === expectedBase,
    'Base changed. Bring the current main into feature/' + id + ' and run pnpm factory rebase ' + id + '.',
  );
  const result = state(id);
  ensure(result.stage === 'ready', 'Blocked at ' + result.stage + '. ' + result.todo);
  ensure(
    !git('diff', '--name-only', '-z') && !git('ls-files', '--others', '--exclude-standard', '-z'),
    'Stage all reviewed artifacts and implementation files.',
  );
  const allowed = new Set(
    [
      'config.json',
      'base.json',
      'ledger.json',
      'proof.json',
      'CONTEXT.md',
      ...(config.risk === 'high' ? ['red.json', 'slices.json'] : []),
      ...stagesFor(config.risk).flatMap((s) => [heading(s), s.toUpperCase() + '.reply.md']),
    ].map((p) => folder + '/' + p),
  );
  const names = split(
    git('diff', '--cached', '--no-renames', '--name-only', '-z', config.base, '--', '.features'),
  );
  ensure(
    names.length &&
      names.every((n) => allowed.has(n)) &&
      [...allowed].every((n) => !existsSync(n) || names.includes(n)),
    'Unexpected or untracked feature metadata.',
  );
  return result;
}

// Main moved and the branch now contains it (rebase or merge). Record that commit as the new base.
// Evidence and reviews bound to the old base or tree go stale by themselves; see docs/factory-loop.md.
export function rebase(id) {
  const { folder, moved } = configOf(id, true);
  ensure(moved.length, 'Update main and bring it into feature/' + id + ' first, e.g. git rebase main.');
  const main = moved.reduce((a, b) => (ancestor(a, b) ? b : a));
  ensure(!git('ls-tree', main, '--', folder), 'Use a fresh ID for this feature.');
  ensure(!git('ls-files', '-u'), 'Resolve merge conflicts.');
  save(folder + '/base.json', { base: main });
}
