// All clients get the same SKILL.md. Cursor can read .agents/skills directly.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--check')) {
  throw new Error('Usage: node tools/skills/sync.mjs [--check]');
}
const check = args[0] === '--check';
const root = fileURLToPath(new URL('../../', import.meta.url));
const source = join(root, '.agents', 'skills');
const target = join(root, '.claude', 'skills');
const catalog = readFileSync(join(root, 'AGENTS.md'), 'utf8');
const skills = [...catalog.matchAll(/^\| [^|]+ \| `([a-z0-9-]+)` \|\r?$/gm)].map((match) => match[1]);
const normalize = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const problems = [];

if (skills.length === 0 || new Set(skills).size !== skills.length) {
  throw new Error('AGENTS.md needs a non-empty table of unique skill names.');
}

for (const base of ['.agents', '.claude']) {
  for (const dir of [join(root, base), join(root, base, 'skills')]) {
    const stat = lstatSync(dir, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) {
      throw new Error(`Expected a real directory at ${dir}`);
    }
  }
}

for (const name of readdirSync(source)) {
  if (!name.startsWith('.') && !skills.includes(name)) {
    problems.push(`List ${name} in the AGENTS.md procedures table.`);
  }
}
for (const name of skills) {
  const file = join(source, name, 'SKILL.md');
  if (
    !lstatSync(join(source, name), { throwIfNoEntry: false })?.isDirectory() ||
    !existsSync(file) ||
    !lstatSync(file).isFile()
  ) {
    problems.push(`Missing source .agents/skills/${name}/SKILL.md`);
    continue;
  }
  const body = normalize(file);
  const metadata = /^---\nname: ([a-z0-9-]+)\ndescription: ([^\n]+)\n---\n\s*\S/.exec(body);
  if (!metadata || metadata[1] !== name || !metadata[2].trim() || metadata[2].includes(': ')) {
    problems.push(`Invalid name or description for ${name}. Use a single plain line for each field.`);
    continue;
  }
  const copy = join(target, name, 'SKILL.md');
  const directory = lstatSync(join(target, name), { throwIfNoEntry: false });
  if (directory && !directory.isDirectory()) {
    problems.push(`Expected a directory for Claude Code skill ${name}.`);
    continue;
  }
  const stat = lstatSync(copy, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink > 1)) {
    problems.push(`Refusing a linked or non-file Claude Code copy: ${name}`);
    continue;
  }
  if (stat && normalize(copy) === body) {
    continue;
  }
  if (check) {
    problems.push(`Outdated Claude Code copy: ${name}`);
  } else {
    mkdirSync(join(target, name), { recursive: true });
    writeFileSync(copy, body);
  }
}

if (problems.length) {
  process.stderr.write(`${problems.join('\n')}\nEdit the sources in .agents/skills or the table in AGENTS.md, never .claude/skills, then run node tools/skills/sync.mjs\n`);
  process.exitCode = 1;
} else {
  process.stdout.write(`Skills: ${skills.length} ${check ? 'verified' : 'synchronized'}\n`);
}
