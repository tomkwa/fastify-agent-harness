import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const folders = ['apps', 'packages', 'db', 'tools'];
const skipped = /(^|\/)(node_modules|dist|reports|\.stryker-tmp)(\/|$)/;

function inScript(path, text) {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const found = new Map();
  const add = (ranges) => ranges?.forEach(({ pos, end }) => found.set(pos, { pos, end }));
  const visit = (node) => {
    if (node.kind !== ts.SyntaxKind.JsxText && node.getChildCount(source) === 0) {
      add(ts.getLeadingCommentRanges(text, node.getFullStart()));
      add(ts.getTrailingCommentRanges(text, node.end));
    }
    node.getChildren(source).forEach(visit);
  };
  visit(source);
  return [...found.values()].filter(({ pos }) => !text.startsWith('/// <reference', pos));
}

const inSql = (text) =>
  [...text.matchAll(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g)].flatMap((match) =>
    match[0].startsWith("'") ? [] : [{ pos: match.index, end: match.index + match[0].length }]);

export const commentsIn = (path, text) => (path.endsWith('.sql') ? inSql(text) : inScript(path, text));

export function codeFiles(root) {
  const inside = folders.flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true }).map((name) => folder + '/' + name.replaceAll('\\', '/')));
  return [...inside, ...readdirSync(root)].filter((path) => /\.(ts|mjs|cjs|sql)$/.test(path) && !skipped.test(path)).sort();
}

if (process.argv[1] === import.meta.filename) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  const places = codeFiles(root).flatMap((path) => {
    const text = readFileSync(join(root, path), 'utf8');
    return commentsIn(path, text).map(({ pos }) => path + ':' + text.slice(0, pos).split('\n').length);
  });
  if (places.length) {
    process.stderr.write('[QUALITY-005] A comment in the code. Say it with a name, a smaller function or a test:\n' + places.join('\n') + '\n');
    process.exitCode = 1;
  } else {
    process.stdout.write('PASS no comments in the code.\n');
  }
}
