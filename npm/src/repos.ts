// Lógica común de las herramientas *all: argumentos, búsqueda de repos,
// estado de las ramas y formato de salida. Espejo de python/src/devkit/repos.py.
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { git, sym, c, fail, helpIf, pool, requireGit } from './cli.js';

export interface Opts {
  root: string;
  jobs: number;
  dryRun: boolean;
  fetch: boolean;
  flags: Set<string>; // flags extra de la herramienta (p. ej. --default)
  args: string[];     // argumentos que van delante de la carpeta (p. ej. <rama>)
}

export interface Allow {
  dryRun?: boolean;
  fetch?: boolean;
  flags?: string[];
  /** Nombres de los argumentos obligatorios antes de [carpeta]; puede depender de los flags. */
  args?: (o: Opts) => string[];
}

export const COMMON_HELP = `
  [carpeta]   dónde buscar repos, hasta 2 niveles (por defecto, la actual)
  -j N        repos en paralelo (por defecto 8)`;

/** Parsea los argumentos comunes. Solo acepta --dry-run/--fetch si la herramienta los admite. */
export function parseArgs(argv: string[], help: string, allow: Allow = {}): Opts {
  helpIf(argv, help);
  const o: Opts = { root: '.', jobs: 8, dryRun: false, fetch: false, flags: new Set(), args: [] };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '-j' || a === '--jobs') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) fail('-j necesita un número entero mayor que 0');
      o.jobs = n;
    } else if (allow.dryRun && (a === '-n' || a === '--dry-run')) o.dryRun = true;
    else if (allow.fetch && a === '--fetch') o.fetch = true;
    else if (allow.flags?.includes(a)) o.flags.add(a);
    else if (a.startsWith('-') && a !== '-') fail(`opción desconocida: ${a} (usa -h para ver la ayuda)`);
    else positional.push(a);
  }
  const names = allow.args?.(o) ?? [];
  if (positional.length < names.length) fail(`falta el argumento <${names[positional.length]}> (usa -h para ver la ayuda)`);
  o.args = positional.splice(0, names.length);
  if (positional.length > 1) fail(`sobra el argumento: ${positional[1]}`);
  o.root = resolve(positional[0] ?? '.');
  if (!existsSync(o.root)) fail(`no existe la carpeta ${o.root}`);
  return o;
}

const subdirs = (dir: string): string[] => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .map((e) => join(dir, e.name))
      .sort();
  } catch { return []; }
};
const isRepo = (d: string) => existsSync(join(d, '.git')); // dir o archivo (worktrees)

/** Repos en root: primero los de nivel 1, luego los de nivel 2. */
export function findRepos(root: string): string[] {
  const lvl1 = subdirs(root);
  return [...lvl1.filter(isRepo), ...lvl1.flatMap(subdirs).filter(isRepo)];
}

export interface Branch {
  ref: string;        // refs/heads/dev
  name: string;       // dev
  upstream: string;   // refs/remotes/origin/dev ('' si no tiene)
  remote: string;     // origin
  remoteRef: string;  // refs/heads/dev (la rama en el remoto)
  current: boolean;
  gone: boolean;      // tiene upstream configurado pero ya no existe
  safe: boolean;      // (si gone) todos sus commits siguen en algún remoto: se puede borrar
  ahead: number;      // commits locales que no están en el upstream
  behind: number;     // commits del upstream que no están en local
}

export async function branches(dir: string): Promise<Branch[]> {
  const current = (await git(['symbolic-ref', '-q', 'HEAD'], dir)).stdout;
  const fmt = '%(refname)%09%(upstream)%09%(upstream:remotename)%09%(upstream:remoteref)';
  const out = (await git(['for-each-ref', `--format=${fmt}`, 'refs/heads'], dir)).stdout;
  const result: Branch[] = [];
  for (const line of out.split('\n').filter(Boolean)) {
    const [ref = '', upstream = '', remote = '', remoteRef = ''] = line.split('\t');
    const b: Branch = {
      ref, name: ref.replace('refs/heads/', ''), upstream, remote, remoteRef,
      current: ref === current, gone: false, safe: false, ahead: 0, behind: 0,
    };
    if (upstream) {
      b.gone = (await git(['show-ref', '--verify', '--quiet', upstream], dir)).code !== 0;
      if (b.gone) {
        const contains = ['for-each-ref', '--count=1', '--format=x', '--contains', ref, 'refs/remotes'];
        b.safe = (await git(contains, dir)).stdout !== '';
      } else {
        const counts = (await git(['rev-list', '--left-right', '--count', `${ref}...${upstream}`], dir)).stdout;
        [b.ahead, b.behind] = counts.split(/\s+/).map(Number) as [number, number];
      }
    }
    result.push(b);
  }
  return result;
}

/** fetch de todos los remotos. Devuelve el error, o null si fue bien. */
export async function fetchAll(dir: string): Promise<string | null> {
  const r = await git(['fetch', '--all', '--prune', '--quiet'], dir);
  return r.code === 0 ? null : (r.stderr.split('\n')[0] ?? 'error desconocido');
}

/** Explicación común para una rama cuyo remoto ya no existe. */
export const goneWhy = (b: Branch) =>
  b.safe ? 'la rama remota ya no existe: pruneall' : 'la rama remota ya no existe y tiene commits que solo están en local';

export const commits = (n: number) => (n === 1 ? '1 commit' : `${n} commits`);

/** Lo que una herramienta informa de un repo. */
export class Report {
  lines: string[] = [];
  note = '';
  failed = false;
  bytes = 0; // espacio liberado (cleanall)
  line(symbol: string, name: string, why = '') {
    this.lines.push(`  ${symbol} ${name}${why ? ' ' + c.dim(`(${why})`) : ''}`);
  }
  ok(name: string, why = '') { this.line(c.green(sym.ok), name, why); }
  skip(name: string, why: string) { this.line(c.yellow(sym.skip), name, why); }
  todo(name: string, why: string) { this.line(c.yellow(sym.todo), name, why); }
  err(name: string, why: string) { this.failed = true; this.line(c.red(sym.err), name, why); }
}

/**
 * Ejecuta fn en cada repo (en paralelo) e imprime los informes en orden.
 * Código de salida 1 si algún repo informó un error.
 */
export async function forEachRepo(
  o: Opts, fn: (dir: string, r: Report) => Promise<void>, after?: (reports: Report[]) => void,
): Promise<void> {
  await requireGit();
  const repos = findRepos(o.root);
  if (!repos.length) { console.log(`${sym.info} No hay repos git en ${o.root}`); return; }
  if (o.dryRun) console.log(`${sym.info} Simulación (--dry-run): no se cambia nada`);

  let failed = false;
  const reports: Report[] = [];
  const run = async (dir: string) => {
    const r = new Report();
    try { await fn(dir, r); } catch (e) { r.err('error inesperado', String(e)); }
    return { dir, r };
  };
  await pool(repos, o.jobs, run, ({ dir, r }) => {
    const name = relative(o.root, dir).replaceAll('\\', '/');
    console.log(`\n${c.bold(`=== ${name} ===`)}${r.note ? ' ' + c.dim(r.note) : ''}`);
    if (r.lines.length) console.log(r.lines.join('\n'));
    failed ||= r.failed;
    reports.push(r);
  });
  after?.(reports);
  // exitCode (no exit()) para no cortar la salida pendiente en tuberías
  process.exitCode = failed ? 1 : 0;
}
