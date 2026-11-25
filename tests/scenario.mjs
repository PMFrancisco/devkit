// Escenario de prueba con todos los casos que manejan las herramientas.
//
//   origin.git            remoto compartido
//   a/          (nivel 1) main y dev por detrás · subir con 1 commit por subir
//                         borrada: remoto borrado, commits en el remoto → se puede borrar
//                         sola: remoto borrado, 1 commit solo local → NO se puede borrar
//                         local: sin upstream
//   grupo/b/    (nivel 2) main separado del remoto · 1 cambio sin commitear · 1 stash
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const GIT_ENV = {
  ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
};
export const git = (cwd, ...a) => execFileSync('git', a, { cwd, env: GIT_ENV, stdio: 'pipe' }).toString().trim();
const commit = (cwd, msg) => git(cwd, 'commit', '-q', '--allow-empty', '-m', msg);

export function scenario(t) {
  const w = mkdtempSync(join(tmpdir(), 'devkit-'));
  t.after(() => rmSync(w, { recursive: true, force: true }));
  const origin = join(w, 'origin.git'), autor = join(w, 'autor'), a = join(w, 'a'), b = join(w, 'grupo', 'b');

  git(w, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(w, 'clone', '-q', 'origin.git', 'autor');
  commit(autor, 'inicio');
  git(autor, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:dev', 'HEAD:borrada', 'HEAD:sola', 'HEAD:subir');

  git(w, 'clone', '-q', 'origin.git', 'a');
  for (const br of ['dev', 'borrada', 'sola', 'subir']) git(a, 'branch', '-q', '--track', br, `origin/${br}`);
  git(a, 'branch', '-q', 'local');
  git(a, 'checkout', '-q', 'sola'); commit(a, 'trabajo sin subir');
  git(a, 'checkout', '-q', 'subir'); commit(a, 'para subir');
  git(a, 'checkout', '-q', 'main');

  git(w, 'clone', '-q', 'origin.git', join('grupo', 'b'));
  commit(b, 'local'); // main de b se separará del remoto
  writeFileSync(join(b, 'temp.txt'), 'x'); git(b, 'stash', 'push', '-q', '-u');
  writeFileSync(join(b, 'nuevo.txt'), 'x');

  commit(autor, 'nuevo');
  git(autor, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:dev', ':borrada', ':sola');

  return { w, origin, a, b, head: git(autor, 'rev-parse', 'HEAD') };
}

// Regex de una línea de salida, aceptando los símbolos Unicode y su versión ASCII.
const SYM = { ok: '✔|OK', err: '✘|X', skip: '-', up: '↑|\\^', down: '↓|v', both: '↕|<>', todo: '→|>', none: '·|\\.' };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const L = (sym, name, why) =>
  new RegExp(`^  (?:${SYM[sym]}) ${esc(name)}${why === undefined ? '$' : ` \\(${esc(why)}\\)$`}`, 'm');

/**
 * Repo con dependencias y cachés para cleanall.
 *   se borran:   node_modules/, packages/web/node_modules/, .venv/, src/__pycache__/, tests/__pycache__/
 *   con --build: dist/
 *   nunca:       .env (ignorado, pero no es dependencia) · venv/ (git no lo ignora) · target/ (no hay Cargo.toml)
 *                legacy/node_modules/ (tiene archivos versionados) · shared/ (destino de un enlace en node_modules)
 */
export function depsScenario(t) {
  const w = mkdtempSync(join(tmpdir(), 'devkit-deps-'));
  t.after(() => rmSync(w, { recursive: true, force: true }));
  const p = join(w, 'proj');
  const file = (rel, bytes) => {
    mkdirSync(dirname(join(p, rel)), { recursive: true });
    writeFileSync(join(p, rel), 'x'.repeat(bytes));
  };
  mkdirSync(p);
  git(p, 'init', '-q', '-b', 'main');
  writeFileSync(join(p, '.gitignore'), 'node_modules/\n.venv/\n__pycache__/\ndist/\n.env\n');
  file('src/app.py', 10);
  file('shared/lib.js', 10);
  file('legacy/node_modules/kept.js', 10);
  git(p, 'add', '.gitignore', 'src', 'shared');
  git(p, 'add', '-f', 'legacy/node_modules/kept.js');
  git(p, 'commit', '-q', '-m', 'inicio');

  file('node_modules/pkg/index.js', 3000);
  file('node_modules/pkg/README.md', 1000);
  file('packages/web/node_modules/a.js', 500);
  file('.venv/pyvenv.cfg', 20);
  file('.venv/lib/x.py', 2000);
  file('src/__pycache__/app.pyc', 100);
  file('tests/__pycache__/t.pyc', 100);
  file('dist/out.js', 700);
  file('.env', 5);
  file('venv/pyvenv.cfg', 20);
  file('target/debug/bin', 50);
  // Enlace a código fuera de node_modules (como hacen pnpm y los workspaces): nunca se sigue
  symlinkSync(join(p, 'shared'), join(p, 'node_modules', 'shared-link'), 'junction');
  return { w, p };
}
