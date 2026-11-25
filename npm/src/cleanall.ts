#!/usr/bin/env node
// cleanall: deletes git-ignored dependencies and caches (node_modules, .venv…)
import { existsSync, lstatSync, readdirSync, rmSync, type Dirent } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { git, sym, formatSize } from './cli.js';
import { parseArgs, forEachRepo, COMMON_HELP, type Report } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Uso: cleanall [carpeta] [-j N] [--build] [--dry-run]

Borra, en cada repo git, las carpetas de dependencias y cachés que se pueden
regenerar, para liberar disco:

  node_modules
  .venv, venv           (solo si son entornos virtuales de Python)
  __pycache__, .pytest_cache, .mypy_cache, .ruff_cache, .tox
  target                (solo si hay un Cargo.toml al lado)

Solo borra una carpeta si git la ignora y no tiene archivos versionados,
así que nunca toca código ni archivos que aún no has commiteado. Tampoco
toca otros archivos ignorados como .env. Nunca sigue enlaces simbólicos.
${COMMON_HELP}
  --build        incluye también dist/ y build/ (salidas de compilación)
  -n, --dry-run  muestra qué borraría y cuánto ocupa, sin borrar nada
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
      r.skip(name, 'tiene archivos versionados: no se toca'); continue;
    }
    if (!ignored.has(name)) { r.skip(name, 'git no la ignora: no se toca'); continue; }
    const bytes = sizeOf(p);
    if (!o.dryRun) {
      try { rmSync(p, { recursive: true, force: true, maxRetries: 3 }); }
      catch (e) { r.err(name, `no se pudo borrar: ${(e as Error).message.split('\n')[0]}`); continue; }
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
    const what = `${count > 1 ? `${count} carpetas, ` : ''}${formatSize(bytes)}`;
    if (o.dryRun) r.todo(name, `se borraría, ${what}`);
    else r.ok(name, what);
  }
}, (reports: Report[]) => {
  const total = reports.reduce((s, r) => s + r.bytes, 0);
  if (!total) console.log(`\n${sym.info} Nada que limpiar`);
  else if (o.dryRun) console.log(`\n${sym.info} Total: ${formatSize(total)} (se liberaría)`);
  else console.log(`\n${sym.info} Total liberado: ${formatSize(total)}. Para recuperarlas, reinstala en cada proyecto (npm install, uv sync, cargo build…)`);
});
