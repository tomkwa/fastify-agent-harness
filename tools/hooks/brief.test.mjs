import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { root } from './files.mjs';

function invoke(config, input) {
  const { hooks } = JSON.parse(readFileSync(join(root, config), 'utf8'));
  const { command } = hooks.UserPromptSubmit[0].hooks[0];
  const result = spawnSync('sh', ['-c', command], {
    cwd: root,
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    input,
    encoding: 'utf8',
    timeout: 10_000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_BODY/);
  return JSON.parse(result.stdout);
}

for (const config of ['.codex/hooks.json', '.claude/settings.json']) {
  const send = (prompt) => invoke(config, JSON.stringify({ prompt }));
  void test(config + ' ignores ordinary text, non-leading markers and malformed input', () => {
    assert.deepEqual(send('Explain [feature billing getInvoiceAmount] PRIVATE_BODY'), {});
    assert.deepEqual(send('[feature billing $(PRIVATE_BODY)]'), {});
    assert.deepEqual(invoke(config, 'PRIVATE_BODY'), {});
  });
  void test(config + ' injects only the brief for a single module or a valid dependency', () => {
    for (const [marker, method] of [
      ['[feature billing getInvoiceAmount]', 'getInvoiceAmount'],
      ['[feature orders invoiceTotal billing]', 'invoiceTotal'],
    ]) {
      const { hookSpecificOutput } = send(marker + '\nPRIVATE_BODY');
      assert.equal(hookSpecificOutput.hookEventName, 'UserPromptSubmit');
      assert.ok(hookSpecificOutput.additionalContext.includes(method));
      assert.ok(hookSpecificOutput.additionalContext.includes('implement-feature/SKILL.md'));
    }
  });
  void test(config + ' reports a forbidden reverse dependency before implementation', () => {
    const { hookSpecificOutput } = send('[feature billing loadOrder orders] PRIVATE_BODY');
    assert.equal(hookSpecificOutput.hookEventName, 'UserPromptSubmit');
    assert.ok(hookSpecificOutput.additionalContext.includes('[FACTORY-001]'));
    assert.ok(hookSpecificOutput.additionalContext.includes('pnpm brief'));
  });
}
