// Utilidades comunes para todas las herramientas (sin dependencias).
import { spawn, spawnSync } from 'node:child_process';

const isWin = process.platform === 'win32';

// La consola clásica de Windows (cmd/PowerShell fuera de Windows Terminal)
// no siempre pinta bien ✔/✘: ahí usamos ASCII.
const unicode = !isWin || Boolean(process.env.WT_SESSION || process.env.TERM_PROGRAM);
export const sym = unicode
  ? { ok: '✔', err: '✘', skip: '-', info: 'ℹ' }
  : { ok: 'OK', err: 'X', skip: '-', info: 'i' };

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (s) => (color ? `\x1b[${code}m${s}\x1b[0m` : String(s));
export const c = { green: paint(32), red: paint(31), yellow: paint(33), dim: paint(2), bold: paint(1) };

/** Ejecuta git sin shell (igual en todos los SO). Nunca lanza excepción. */
export function git(args, cwd) {
  return new Promise((resolve) => {
    const p = spawn('git', args, { cwd, windowsHide: true });
    let stdout = '', stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.on('error', (e) => resolve({ code: -1, stdout, stderr: e.message }));
    p.on('close', (code) => resolve({ code, stdout: stdout.trim(), stderr: stderr.trim() }));
  });
}

/** Ejecuta npm mostrando su salida. En Windows npm es npm.cmd y necesita shell. */
export function npm(args, opts = {}) {
  return spawnSync('npm', args, { stdio: 'inherit', shell: isWin, ...opts }).status ?? 1;
}

/** Comprueba que git está instalado; si no, avisa y sale. */
export async function requireGit() {
  const { code } = await git(['--version']);
  if (code !== 0) fail('git no está instalado o no está en el PATH');
}

export function fail(msg, code = 1) {
  console.error(`${c.red(sym.err)} ${msg}`);
  process.exit(code);
}

/** Muestra la ayuda y sale si se pasa -h/--help. */
export function helpIf(argv, text) {
  if (argv.includes('-h') || argv.includes('--help')) {
    console.log(text.trim());
    process.exit(0);
  }
}

/** Ejecuta tareas async con concurrencia limitada, devolviendo resultados en orden. */
export async function pool(items, limit, fn, onResult) {
  const results = new Array(items.length);
  const done = new Array(items.length).fill(false);
  let next = 0, printed = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
      done[i] = true;
      // Emitir en orden según van terminando
      while (printed < items.length && done[printed]) onResult?.(results[printed++]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
