import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PULLALL = fileURLToPath(new URL('../bin/pullall.js', import.meta.url));
const ENV = { ...process.env, NO_COLOR: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t',
  GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (cwd, ...a) => execFileSync('git', a, { cwd, env: ENV, stdio: 'pipe' }).toString();
const pullall = (dir) => execFileSync(process.execPath, [PULLALL, dir], { env: ENV }).toString();

test('actualiza ramas en repos a 1 y 2 niveles y detecta divergencias', (t) => {
  const w = mkdtempSync(join(tmpdir(), 'pullall-'));
  t.after(() => rmSync(w, { recursive: true, force: true }));

  git(w, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(w, 'clone', '-q', 'origin.git', 'autor');
  const autor = join(w, 'autor');
  git(autor, 'commit', '-q', '--allow-empty', '-m', 'inicio');
  git(autor, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:dev', 'HEAD:borrada');

  // Repo en nivel 1 con main (actual), dev y una rama cuyo remoto se borrará
  git(w, 'clone', '-q', 'origin.git', 'a');
  const a = join(w, 'a');
  git(a, 'branch', '-q', '--track', 'dev', 'origin/dev');
  git(a, 'branch', '-q', '--track', 'borrada', 'origin/borrada');

  // Repo en nivel 2 con un commit local divergente en main
  git(w, 'clone', '-q', 'origin.git', join('grupo', 'b'));
  const b = join(w, 'grupo', 'b');
  git(b, 'commit', '-q', '--allow-empty', '-m', 'local');

  // Nuevos commits en remoto
  git(autor, 'commit', '-q', '--allow-empty', '-m', 'nuevo');
  git(autor, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:dev', ':borrada');
  const head = git(autor, 'rev-parse', 'HEAD').trim();

  const out = pullall(w);
  assert.match(out, /=== a ===/);
  assert.match(out, /=== grupo\/b ===/);
  assert.match(out, /(✔|OK) main/);
  assert.match(out, /(✔|OK) dev/);
  assert.match(out, /- borrada \(la rama remota ya no existe\)/);
  assert.match(out, /(✘|X) main \(no es fast-forward/);
  assert.equal(git(a, 'rev-parse', 'main').trim(), head);
  assert.equal(git(a, 'rev-parse', 'dev').trim(), head);
});

test('-h muestra la ayuda', () => {
  const out = execFileSync(process.execPath, [PULLALL, '-h']).toString();
  assert.match(out, /Uso: pullall/);
});
