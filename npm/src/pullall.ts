#!/usr/bin/env node
// pullall: fetch + fast-forward de todas las ramas de todos los repos
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { git, sym, c, helpIf, pool, requireGit, fail } from './cli.js';

const argv = process.argv.slice(2);
helpIf(argv, `
Uso: pullall [carpeta] [-j N]

Hace fetch y fast-forward de todas las ramas con upstream en cada repo git
que haya en [carpeta] (por defecto, la actual), hasta 2 niveles de profundidad.
Nunca hace merges reales ni toca ramas con cambios divergentes.

  -j N   repos en paralelo (por defecto 8)
`);

let jobs = 8;
const ji = argv.indexOf('-j');
if (ji !== -1) { jobs = Math.max(1, Number(argv[ji + 1]) || 1); argv.splice(ji, 2); }
const root = resolve(argv[0] ?? '.');
if (!existsSync(root)) fail(`no existe la carpeta ${root}`);
await requireGit();

const subdirs = (dir: string): string[] => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => join(dir, e.name))
      .sort();
  } catch { return []; }
};
const isRepo = (d: string) => existsSync(join(d, '.git')); // dir o archivo (worktrees)

// Primero nivel 1, luego nivel 2
const lvl1 = subdirs(root);
const repos = [...lvl1.filter(isRepo), ...lvl1.flatMap(subdirs).filter(isRepo)];
if (!repos.length) { console.log(`${sym.info} No hay repos git en ${root}`); process.exit(0); }

async function update(dir: string): Promise<{ dir: string; out: string[] }> {
  const out: string[] = [];
  const ok = (n: string) => out.push(`  ${c.green(sym.ok)} ${n}`);
  const ko = (n: string, why: string) => out.push(`  ${c.red(sym.err)} ${n} ${c.dim(`(${why})`)}`);

  const f = await git(['fetch', '--all', '--prune', '--quiet'], dir);
  if (f.code !== 0) {
    out.push(`  ${c.red(sym.err)} falló el fetch ${c.dim(f.stderr.split('\n')[0] ?? '')}`);
    return { dir, out };
  }

  const current = (await git(['symbolic-ref', '-q', 'HEAD'], dir)).stdout;
  const refs = (await git(['for-each-ref', '--format=%(refname) %(upstream)', 'refs/heads'], dir)).stdout;

  for (const line of refs.split('\n').filter(Boolean)) {
    const [ref = '', up = ''] = line.split(' ');
    const name = ref.replace('refs/heads/', '');
    if (!up) continue;
    if ((await git(['show-ref', '--verify', '--quiet', up], dir)).code !== 0) {
      out.push(`  ${c.yellow(sym.skip)} ${name} ${c.dim('(la rama remota ya no existe)')}`);
      continue;
    }
    if (ref === current) {
      (await git(['merge', '--ff-only', '--quiet', up], dir)).code === 0
        ? ok(name) : ko(name, 'no es fast-forward o tiene cambios locales');
    } else {
      (await git(['fetch', '--quiet', '.', `${up}:${ref}`], dir)).code === 0
        ? ok(name) : ko(name, 'se ha separado del remoto');
    }
  }
  return { dir, out };
}

await pool(repos, jobs, update, ({ dir, out }) => {
  console.log(`\n${c.bold(`=== ${relative(root, dir).replaceAll('\\', '/')} ===`)}`);
  if (out.length) console.log(out.join('\n'));
});
