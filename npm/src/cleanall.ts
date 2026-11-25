#!/usr/bin/env node
// cleanall: deletes git-ignored dependencies and caches (node_modules, .venv…)
import { existsSync, lstatSync, readdirSync, rmSync, type Dirent } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { git, sym, formatSize } from './cli.js';
import { parseArgs, forEachRepo, COMMON_HELP, type Report } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Usage: cleanall [folder] [-j N] [--build] [--dry-run]

Deletes, in every git repo, the dependency and cache folders that can be
regenerated, to free up disk space:

  node_modules
  .venv, venv           (only if they are Python virtual environments)
  __pycache__, .pytest_cache, .mypy_cache, .ruff_cache, .tox
  target                (only if there is a Cargo.toml next to it)

A folder is only deleted if git ignores it and it has no tracked files, so it
never touches code or files you have not committed yet. It does not touch
other ignored files such as .env either. It never follows symbolic links.
${COMMON_HELP}
  --build        also include dist/ and build/ (build outputs)
  -n, --dry-run  show what would be deleted and how much space it takes,
                 without deleting anything
`, { dryRun: true, flags: ['--build'] });

const isVenv = (d: string) => existsSync(join(d, 'pyvenv.cfg'));
const always = () => true;
/** Regenerable folders. The condition avoids false positives (e.g. a "target" folder that is not Rust's). */
const RULES: Record<string, (dir: string) => boolean> = {
  node_modules: always,
  '.venv': isVenv,
  venv: isVenv,
  __pycache__: always,
  '.pytest_cache': always,
  '.mypy_cache': always,
  '.ruff_cache': always,
  '.tox': always,
  target: (d) => existsSync(join(d, '..', 'Cargo.toml')),
  ...(o.flags.has('--build') ? { dist: always, build: always } : {}),
};
const GROUPED = new Set(['__pycache__']); // usually many of them: report as one line

const list = (dir: string): Dirent[] => {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  } catch { return []; }
};

/** Candidate folders inside the repo. Never descends into .git, nested repos or links. */
function find(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of list(dir)) {
      if (!e.isDirectory() || e.name === '.git') continue; // isDirectory() is false for symlinks and junctions
      const p = join(dir, e.name);
      if (Object.hasOwn(RULES, e.name) && RULES[e.name]!(p)) out.push(p);
      else if (!existsSync(join(p, '.git'))) walk(p);
    }
  };
  walk(root);
  return out;
}

/** Total size of regular files, without following links. */
function sizeOf(dir: string): number {
  let total = 0;
  for (const e of list(dir)) {
    const p = join(dir, e.name);
    if (e.isDirectory()) total += sizeOf(p);
    else if (e.isFile()) { try { total += lstatSync(p).size; } catch { /* desaparecido */ } }
  }
  return total;
}

await forEachRepo(o, async (dir, r) => {
  const found = find(dir);
  if (!found.length) return;
  const rel = (p: string) => relative(dir, p).split(sep).join('/');

  // Paths via stdin (-z): no issues with quoting, non-ASCII names or Windows command-line length
  const res = await git(['check-ignore', '--stdin', '-z'], dir, found.map(rel).join('\0') + '\0');
  const ignored = new Set(res.stdout.split('\0').filter(Boolean));

  const groups = new Map<string, { count: number; bytes: number; first: string }>();
  const done: Array<[string, number, number]> = []; // [name, bytes, folders]
  for (const p of found) {
    const name = rel(p);
    if ((await git(['ls-files', '-z', '--', name], dir)).stdout) {
      r.skip(name, 'has tracked files: left alone'); continue;
    }
    if (!ignored.has(name)) { r.skip(name, 'not ignored by git: left alone'); continue; }
    const bytes = sizeOf(p);
    if (!o.dryRun) {
      try { rmSync(p, { recursive: true, force: true, maxRetries: 3 }); }
      catch (e) { r.err(name, `could not delete: ${(e as Error).message.split('\n')[0]}`); continue; }
    }
    r.bytes += bytes;
    const base = basename(p);
    if (GROUPED.has(base)) {
      const g = groups.get(base) ?? { count: 0, bytes: 0, first: name };
      groups.set(base, { ...g, count: g.count + 1, bytes: g.bytes + bytes });
    } else done.push([name, bytes, 1]);
  }
  for (const [base, g] of groups) done.push([g.count > 1 ? base : g.first, g.bytes, g.count]);

  for (const [name, bytes, count] of done) {
    const what = `${count > 1 ? `${count} folders, ` : ''}${formatSize(bytes)}`;
    if (o.dryRun) r.todo(name, `would be deleted, ${what}`);
    else r.ok(name, what);
  }
}, (reports: Report[]) => {
  const total = reports.reduce((s, r) => s + r.bytes, 0);
  if (!total) console.log(`\n${sym.info} Nothing to clean`);
  else if (o.dryRun) console.log(`\n${sym.info} Total: ${formatSize(total)} (would be freed)`);
  else console.log(`\n${sym.info} Total freed: ${formatSize(total)}. To get them back, reinstall in each project (npm install, uv sync, cargo build…)`);
});
