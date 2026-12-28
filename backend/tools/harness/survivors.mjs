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
// HTTP tests cannot stand in for all unit tests of a package: its rules would never be measured.
const packages = Map.groupBy(Object.entries(files), ([file]) => file.split('/').slice(0, 2).join('/'));
const untested = [...packages].filter(([, group]) => {
  const mutants = group.flatMap(([, { mutants }]) => mutants);
  return mutants.length && mutants.every((m) => m.status === 'NoCoverage');
});
if (untested.length) {
  process.stderr.write('[TEST-002] No unit test runs any rule of ' + untested.map(([name]) => name).join(', ') +
    '. Add unit tests in its tests folder.\n');
  process.exitCode = 1;
}
const survived = list('Survived');
if (survived.length) {
  process.stderr.write('[TEST-001] Unit tests still pass after these changes to the logic:\n' + survived.join('\n') +
    '\nAdd an input and an exact expected value that tells them apart, or simplify the expression.\n');
  process.exitCode = 1;
} else if (!untested.length) {
  process.stdout.write('PASS no logic mutant survived.\n');
}
