// Utilidades comunes para todas las herramientas (sin dependencias).
import { spawn, spawnSync, type SpawnSyncOptions } from 'node:child_process';

const isWin = process.platform === 'win32';

// Salida limpia con `| head` (la tubería se cierra antes de terminar de escribir)
process.stdout.on('error', (e: NodeJS.ErrnoException) => { if (e.code === 'EPIPE') process.exit(0); throw e; });

// La consola clásica de Windows (cmd/PowerShell fuera de Windows Terminal)
// no siempre pinta bien ✔/✘: ahí usamos ASCII.
const unicode = !isWin || Boolean(process.env.WT_SESSION || process.env.TERM_PROGRAM);
export const sym = unicode
  ? { ok: '✔', err: '✘', skip: '-', info: 'ℹ', up: '↑', down: '↓', both: '↕', todo: '→', none: '·' }
  : { ok: 'OK', err: 'X', skip: '-', info: 'i', up: '^', down: 'v', both: '<>', todo: '>', none: '.' };

const color = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code: number) => (s: string) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
export const c = { green: paint(32), red: paint(31), yellow: paint(33), dim: paint(2), bold: paint(1) };

export interface RunResult { code: number; stdout: string; stderr: string }

/** Ejecuta git sin shell (igual en todos los SO). Nunca lanza excepción. */
export function git(args: string[], cwd?: string, input?: string): Promise<RunResult> {
  return new Promise((resolve) => {
    // GIT_TERMINAL_PROMPT=0: si faltan credenciales, falla en vez de quedarse esperando
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    const p = spawn('git', args, { cwd, env, windowsHide: true });
    let stdout = '', stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.stdin.on('error', () => {}); // git puede cerrar stdin antes de leerlo todo
    p.stdin.end(input ?? '');
    p.on('error', (e) => resolve({ code: -1, stdout, stderr: e.message }));
    p.on('close', (code) => resolve({ code: code ?? -1, stdout: stdout.trim(), stderr: stderr.trim() }));
  });
}

/** Ejecuta npm mostrando su salida. En Windows npm es npm.cmd y necesita shell. */
export function npm(args: string[], opts: SpawnSyncOptions = {}): number {
  return spawnSync('npm', args, { stdio: 'inherit', shell: isWin, ...opts }).status ?? 1;
}

/** 1536 → "1.5 KB". Trunca (no redondea) para dar lo mismo que la versión de Python. */
export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let k = 0, div = 1024;
  while (k < units.length - 1 && n >= div * 1024) { div *= 1024; k++; }
  const tenths = Math.floor((n * 10) / div);
  return tenths < 100 ? `${Math.floor(tenths / 10)}.${tenths % 10} ${units[k]}` : `${Math.floor(n / div)} ${units[k]}`;
}

/** Comprueba que git está instalado; si no, avisa y sale. */
export async function requireGit(): Promise<void> {
  if ((await git(['--version'])).code !== 0) fail('git no está instalado o no está en el PATH');
}

export function fail(msg: string, code = 1): never {
  console.error(`${c.red(sym.err)} ${msg}`);
  process.exit(code);
}

/** Muestra la ayuda y sale si se pasa -h/--help. */
export function helpIf(argv: string[], text: string): void {
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log(text.trim());
    process.exit(0);
  }
}

/** Ejecuta tareas async con concurrencia limitada; onResult recibe los resultados en orden. */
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
