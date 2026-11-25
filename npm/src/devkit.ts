#!/usr/bin/env node
// devkit: manages this collection of tools
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { npm, git, c, fail } from './cli.js';
import { TOOLS } from './tools.js';

const PKG_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(PKG_DIR, 'package.json'), 'utf8')) as { name: string; version: string };
const REPO = join(PKG_DIR, '..');
const isClone = existsSync(join(REPO, '.git')); // development (npm link) vs. installed from npm

const commands: Record<string, () => void | Promise<void>> = {
  list() {
    for (const [name, desc] of Object.entries(TOOLS)) console.log(`  ${c.bold(name.padEnd(12))} ${desc}`);
  },
  version() {
    console.log(`${pkg.name} ${pkg.version}`);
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
};

const [cmd = ''] = process.argv.slice(2);
if (cmd === '-v' || cmd === '--version') commands.version!();
else if (commands[cmd]) await commands[cmd]();
else {
  console.log(`Usage: devkit <command>

  list       List the available tools
  update     Update devkit to the latest version
  version    Show the installed version

Tools:`);
  commands.list!();
}
