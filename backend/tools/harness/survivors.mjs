// The global mutation score hides a single untested branch, so no logic mutant may survive at all.
// The wording of an Error message is not logic, any other text is. NoCoverage is only reported: HTTP tests are invisible to Stryker.
import { readFileSync } from 'node:fs';

const { files } = JSON.parse(readFileSync('reports/mutation/mutation.json', 'utf8'));
const isMessage = (source, { line, column }) => {
  const lines = source.split('\n').slice(0, line);
  lines.push(lines.pop().slice(0, column - 1));
  return /\bnew (?:Range|Type)?Error\(\s*$/.test(lines.join('\n'));
};
const list = (status) => Object.entries(files).flatMap(([file, { source, mutants }]) => mutants
  .filter((m) => m.status === status && !(m.mutatorName === 'StringLiteral' && isMessage(source, m.location.start)))
  .map((m) => `${file}:${m.location.start.line}:${m.location.start.column} ${m.mutatorName} → ${m.replacement}`));

const uncovered = list('NoCoverage');
if (uncovered.length) {
  process.stdout.write('NOTE no unit test runs this code. Name the HTTP test that does:\n' + uncovered.join('\n') + '\n');
}
const survived = list('Survived');
if (survived.length) {
  process.stderr.write('[TEST-001] Unit tests still pass after these changes to the logic:\n' + survived.join('\n') +
    '\nAdd an input and an exact expected value that tells them apart, or simplify the expression.\n');
  process.exitCode = 1;
} else {
  process.stdout.write('PASS no logic mutant survived.\n');
}
