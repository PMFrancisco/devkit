#!/usr/bin/env node
// devkit: manages this collection of tools
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { npm, git, c, fail } from './cli.js';
import { TOOLS } from './tools.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG_DIR = join(HERE, '..');
const pkg = JSON.parse(readFileSync(join(PKG_DIR, 'package.json'), 'utf8')) as { name: string; version: string };
const REPO = join(PKG_DIR, '..');
const isClone = existsSync(join(REPO, '.git')); // development (npm link) vs. installed from npm

const USAGE = `Usage: devkit <command>

  list          List the available tools
  help [tool]   Show the help of a tool
  update        Update devkit to the latest version
  version       Show the installed version

Tools:`;

const usage = () => {
  console.log(USAGE);
  commands.list!([]);
};

/** Levenshtein edit distance, used to suggest the command the user probably meant. */
function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length]!;
}

function unknown(cmd: string): never {
  if (cmd !== 'devkit' && Object.hasOwn(TOOLS, cmd)) {
    fail(`${cmd} is not a devkit command: it is a tool, run it directly (try: ${cmd} -h)`);
  }
  // On a tie the first command wins, so the order of `commands` matters
  const [best, dist] = Object.keys(commands)
    .map((name) => [name, distance(cmd, name)] as const)
    .sort((x, y) => x[1] - y[1])[0]!;
  if (dist <= 2) fail(`unknown command: ${cmd}. Did you mean ${best}?`);
  fail(`unknown command: ${cmd} (run devkit to see the available commands)`);
}

const commands: Record<string, (args: string[]) => void | Promise<void>> = {
  list() {
    for (const [name, desc] of Object.entries(TOOLS)) console.log(`  ${c.bold(name.padEnd(12))} ${desc}`);
  },
  help([tool]) {
    if (!tool || tool === 'devkit') return usage();
    if (!Object.hasOwn(TOOLS, tool)) fail(`unknown tool: ${tool} (run devkit list to see the available tools)`);
    // Each tool is its own script: ask it for its own help, exactly as `<tool> -h` would
    const r = spawnSync(process.execPath, [join(HERE, `${tool}.js`), '-h'], { stdio: 'inherit' });
    process.exit(r.status ?? 1);
  },
  async update() {
    if (isClone) {
      const r = await git(['pull', '--ff-only', '--quiet'], REPO);
      if (r.code !== 0) fail(r.stderr || 'git pull failed');
      // Rebuild and relink (in case there are new commands)
      process.exit(npm(['install', '--silent'], { cwd: PKG_DIR }) || npm(['link', '--silent'], { cwd: PKG_DIR }));
    }
    process.exit(npm(['install', '-g', `${pkg.name}@latest`]));
  },
  version() {
    console.log(`${pkg.name} ${pkg.version}`);
  },
};

const [cmd = '', ...rest] = process.argv.slice(2);
if (cmd === '-v' || cmd === '--version') commands.version!([]);
else if (cmd === '' || cmd === '-h' || cmd === '--help') usage();
else if (Object.hasOwn(commands, cmd)) await commands[cmd]!(rest);
else unknown(cmd);
