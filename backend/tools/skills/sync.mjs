import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const check = process.argv[2] === '--check';
const read = (path) => readFileSync(join(root, path), 'utf8').replaceAll('\r\n', '\n');

const skill = 'skills/factory/SKILL.md';
const copies = new Map([['.claude/' + skill, read('.agents/' + skill)]]);
for (const file of readdirSync(join(root, '.claude/agents')).filter((name) => name.endsWith('.md'))) {
  const parts = /^---\nname: ([a-z-]+)\ndescription: ([^\n]+)\n(?:[^\n]+\n)*?---\n\n([\s\S]+)$/.exec(read('.claude/agents/' + file));
  if (!parts || parts[1] + '.md' !== file) {
    throw new Error('Give .claude/agents/' + file + ' its own name and one line of description.');
  }
  const [, name, description, instructions] = parts;
  copies.set('.codex/agents/' + name + '.toml',
    'name = ' + JSON.stringify(name) + '\ndescription = ' + JSON.stringify(description) + '\ndeveloper_instructions = ' +
    "'''\n" + instructions.trim() + "\n'''\n");
}

const outdated = [...copies].filter(([path, text]) => !existsSync(join(root, path)) || read(path) !== text);
if (check && outdated.length) {
  process.stderr.write('Outdated copy: ' + outdated.map(([path]) => path).join(', ') +
    '. Edit .agents/skills or .claude/agents and run pnpm skills:sync.\n');
  process.exitCode = 1;
} else if (!check) {
  for (const [path, text] of outdated) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}
