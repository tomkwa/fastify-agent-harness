import { relative } from 'node:path';

const byFile = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0);

export default async function* report(events) {
  const cases = [];
  const parents = new Set();
  for await (const { type, data } of events) {
    if (type === 'test:summary' && !data.file) {
      yield JSON.stringify({ cases: cases.sort(byFile) });
    }
    if (!['test:pass', 'test:fail'].includes(type) || (!data.entryFile && type === 'test:pass')) {
      continue;
    }
    parents.add(data.entryFile + ':' + data.parentId);
    const { error } = data.details;
    const onlyParent = data.details.type === 'suite' || parents.has(data.entryFile + ':' + data.testId);
    if (error?.failureType === 'subtestsFailed' || (!error && onlyParent)) {
      continue;
    }
    cases.push({
      name: data.name,
      file: relative(process.cwd(), data.file).replaceAll('\\', '/'),
      line: data.line,
      column: data.column,
      skipped: Object.hasOwn(data, 'skip') || Object.hasOwn(data, 'todo'),
      failed: type === 'test:fail',
    });
  }
}
