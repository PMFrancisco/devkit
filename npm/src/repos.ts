// Shared logic for the *all tools: arguments, repo discovery, branch
// state and output format. Mirror of python/src/devkit/repos.py.
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { git, sym, c, fail, helpIf, pool, requireGit } from './cli.js';

export interface Opts {
  root: string;
  jobs: number;
  dryRun: boolean;
  fetch: boolean;
  flags: Set<string>; // tool-specific flags (e.g. --default)
  args: string[];     // arguments before the folder (e.g. <branch>)
}

export interface Allow {
  dryRun?: boolean;
  fetch?: boolean;
  flags?: string[];
  /** Names of the required arguments before [folder]; may depend on the flags. */
  args?: (o: Opts) => string[];
}

export const COMMON_HELP = `
  [folder]    where to look for repos, up to 2 levels deep (default: current folder)
  -j N        repos processed in parallel (default 8)`;

/** Parses the common arguments. Only accepts --dry-run/--fetch/flags if the tool allows them. */
export function parseArgs(argv: string[], help: string, allow: Allow = {}): Opts {
  helpIf(argv, help);
  const o: Opts = { root: '.', jobs: 8, dryRun: false, fetch: false, flags: new Set(), args: [] };
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '-j' || a === '--jobs') {
      const n = Number(argv[++i]);
      if (!Number.isInteger(n) || n < 1) fail('-j needs an integer greater than 0');
      o.jobs = n;
    } else if (allow.dryRun && (a === '-n' || a === '--dry-run')) o.dryRun = true;
    else if (allow.fetch && a === '--fetch') o.fetch = true;
    else if (allow.flags?.includes(a)) o.flags.add(a);
    else if (a.startsWith('-') && a !== '-') fail(`unknown option: ${a} (use -h for help)`);
    else positional.push(a);
  }
  const names = allow.args?.(o) ?? [];
  if (positional.length < names.length) fail(`missing argument <${names[positional.length]}> (use -h for help)`);
  o.args = positional.splice(0, names.length);
  if (positional.length > 1) fail(`unexpected argument: ${positional[1]}`);
  o.root = resolve(positional[0] ?? '.');
  if (!existsSync(o.root)) fail(`folder not found: ${o.root}`);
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
const isRepo = (d: string) => existsSync(join(d, '.git')); // dir or file (worktrees)

/** Repos under root: level-1 repos first, then level-2 ones. */
export function findRepos(root: string): string[] {
  const lvl1 = subdirs(root);
  return [...lvl1.filter(isRepo), ...lvl1.flatMap(subdirs).filter(isRepo)];
}

export interface Branch {
  ref: string;        // refs/heads/dev
  name: string;       // dev
  upstream: string;   // refs/remotes/origin/dev ('' if none)
  remote: string;     // origin
  remoteRef: string;  // refs/heads/dev (the branch on the remote)
  current: boolean;
  gone: boolean;      // has an upstream configured, but it no longer exists
  safe: boolean;      // (if gone) all its commits are still on some remote: safe to delete
  ahead: number;      // local commits not in the upstream
  behind: number;     // upstream commits not in the local branch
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

/** Fetches all remotes. Returns the error, or null on success. */
export async function fetchAll(dir: string): Promise<string | null> {
  const r = await git(['fetch', '--all', '--prune', '--quiet'], dir);
  return r.code === 0 ? null : (r.stderr.split('\n')[0] ?? 'error desconocido');
}

/** Shared explanation for a branch whose remote is gone. */
export const goneWhy = (b: Branch) =>
  b.safe ? 'remote branch no longer exists: pruneall' : 'remote branch no longer exists and it has commits that only exist locally';

export const commits = (n: number) => (n === 1 ? '1 commit' : `${n} commits`);

/** What a tool reports about one repo. */
export class Report {
  lines: string[] = [];
  note = '';
  failed = false;
  bytes = 0; // space freed (cleanall)
  line(symbol: string, name: string, why = '') {
    this.lines.push(`  ${symbol} ${name}${why ? ' ' + c.dim(`(${why})`) : ''}`);
  }
  ok(name: string, why = '') { this.line(c.green(sym.ok), name, why); }
  skip(name: string, why: string) { this.line(c.yellow(sym.skip), name, why); }
  todo(name: string, why: string) { this.line(c.yellow(sym.todo), name, why); }
  err(name: string, why: string) { this.failed = true; this.line(c.red(sym.err), name, why); }
}

/**
 * Runs fn on every repo (in parallel) and prints the reports in order.
 * Exit code 1 if any repo reported an error.
 */
export async function forEachRepo(
  o: Opts, fn: (dir: string, r: Report) => Promise<void>, after?: (reports: Report[]) => void,
): Promise<void> {
  await requireGit();
  const repos = findRepos(o.root);
  if (!repos.length) { console.log(`${sym.info} No git repos found in ${o.root}`); return; }
  if (o.dryRun) console.log(`${sym.info} Dry run (--dry-run): nothing is changed`);

  let failed = false;
  const reports: Report[] = [];
  const run = async (dir: string) => {
    const r = new Report();
    try { await fn(dir, r); } catch (e) { r.err('unexpected error', String(e)); }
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
  // exitCode (not exit()) so pending output to pipes is not cut off
  process.exitCode = failed ? 1 : 0;
}
