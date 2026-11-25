// Shared utilities for all tools (no dependencies).
import { spawn, spawnSync, type SpawnSyncOptions } from 'node:child_process';

const isWin = process.platform === 'win32';

// Exit cleanly with `| head` (the pipe closes before we finish writing)
process.stdout.on('error', (e: NodeJS.ErrnoException) => { if (e.code === 'EPIPE') process.exit(0); throw e; });

// The classic Windows console (cmd/PowerShell outside Windows Terminal)
// does not always render ✔/✘ properly: use ASCII there.
const unicode = !isWin || Boolean(process.env.WT_SESSION || process.env.TERM_PROGRAM);
export const sym = unicode
  ? { ok: '✔', err: '✘', skip: '-', info: 'ℹ', up: '↑', down: '↓', both: '↕', todo: '→', none: '·' }
  : { ok: 'OK', err: 'X', skip: '-', info: 'i', up: '^', down: 'v', both: '<>', todo: '>', none: '.' };

const color = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code: number) => (s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
export const c = { green: paint(32), red: paint(31), yellow: paint(33), dim: paint(2), bold: paint(1) };

export interface RunResult { code: number; stdout: string; stderr: string }

/** Runs git without a shell (same on every OS). Never throws. */
export function git(args: string[], cwd?: string, input?: string): Promise<RunResult> {
  return new Promise((resolve) => {
    // GIT_TERMINAL_PROMPT=0: fail instead of hanging when credentials are missing
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    const p = spawn('git', args, { cwd, env, windowsHide: true });
    let stdout = '', stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.stdin.on('error', () => {}); // git may close stdin before reading all of it
    p.stdin.end(input ?? '');
    p.on('error', (e) => resolve({ code: -1, stdout, stderr: e.message }));
    p.on('close', (code) => resolve({ code: code ?? -1, stdout: stdout.trim(), stderr: stderr.trim() }));
  });
}

/** Runs npm, showing its output. On Windows npm is npm.cmd and needs a shell. */
export function npm(args: string[], opts: SpawnSyncOptions = {}): number {
  return spawnSync('npm', args, { stdio: 'inherit', shell: isWin, ...opts }).status ?? 1;
}

/** 1536 → "1.5 KB". Truncates (does not round) so it matches the Python version exactly. */
export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let k = 0, div = 1024;
  while (k < units.length - 1 && n >= div * 1024) { div *= 1024; k++; }
  const tenths = Math.floor((n * 10) / div);
  return tenths < 100 ? `${Math.floor(tenths / 10)}.${tenths % 10} ${units[k]}` : `${Math.floor(n / div)} ${units[k]}`;
}

/** Checks that git is installed; otherwise reports it and exits. */
export async function requireGit(): Promise<void> {
  if ((await git(['--version'])).code !== 0) fail('git no está instalado o no está en el PATH');
}

export function fail(msg: string, code = 1): never {
  console.error(`${c.red(sym.err)} ${msg}`);
  process.exit(code);
}

/** Prints the help text and exits if -h/--help was passed. */
export function helpIf(argv: string[], text: string): void {
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log(text.trim());
    process.exit(0);
  }
}

/** Runs async tasks with limited concurrency; onResult receives the results in order. */
export async function pool<T, R>(
  items: T[], limit: number, fn: (item: T) => Promise<R>, onResult?: (r: R) => void,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  const done: boolean[] = new Array(items.length).fill(false);
  let next = 0, emitted = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
      done[i] = true;
      while (emitted < items.length && done[emitted]) onResult?.(results[emitted++]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
