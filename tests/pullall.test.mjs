// Tests de caja negra: los mismos escenarios contra la implementación de npm y la de Python.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IMPLS } from './impls.mjs';

const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const git = (cwd, ...a) =>
  execFileSync('git', a, { cwd, env: { ...process.env, ...GIT_ENV }, stdio: 'pipe' }).toString();

/** Crea origin + 1 repo en nivel 1 y otro en nivel 2, con distintos casos. */
function scenario(t) {
  const w = mkdtempSync(join(tmpdir(), 'pullall-'));
  t.after(() => rmSync(w, { recursive: true, force: true }));

  git(w, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(w, 'clone', '-q', 'origin.git', 'autor');
  const autor = join(w, 'autor');
  git(autor, 'commit', '-q', '--allow-empty', '-m', 'inicio');
  git(autor, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:dev', 'HEAD:borrada');

  git(w, 'clone', '-q', 'origin.git', 'a');
  const a = join(w, 'a');
  git(a, 'branch', '-q', '--track', 'dev', 'origin/dev');
  git(a, 'branch', '-q', '--track', 'borrada', 'origin/borrada');

  git(w, 'clone', '-q', 'origin.git', join('grupo', 'b'));
  git(join(w, 'grupo', 'b'), 'commit', '-q', '--allow-empty', '-m', 'local'); // diverge

  git(autor, 'commit', '-q', '--allow-empty', '-m', 'nuevo');
  git(autor, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:dev', ':borrada');
  return { w, a, head: git(autor, 'rev-parse', 'HEAD').trim() };
}

for (const impl of IMPLS) {
  describe(`[${impl.name}]`, { skip: impl.skip }, () => {
    const run = (tool, ...args) => impl.run(tool, args);

    test('pullall actualiza repos a 1 y 2 niveles y detecta divergencias', (t) => {
      const { w, a, head } = scenario(t);
      const { stdout, status } = run('pullall', w);
      assert.equal(status, 0);
      assert.match(stdout, /=== a ===/);
      assert.match(stdout, /=== grupo\/b ===/);
      assert.match(stdout, /(✔|OK) main/);
      assert.match(stdout, /(✔|OK) dev/);
      assert.match(stdout, /- borrada \(la rama remota ya no existe\)/);
      assert.match(stdout, /(✘|X) main \(no es fast-forward/);
      assert.ok(stdout.indexOf('=== a ===') < stdout.indexOf('=== grupo/b ==='), 'orden estable');
      assert.equal(git(a, 'rev-parse', 'main').trim(), head);
      assert.equal(git(a, 'rev-parse', 'dev').trim(), head);
    });

    test('pullall -h muestra la ayuda', () => {
      assert.match(run('pullall', '-h').stdout, /Uso: pullall/);
    });

    test('pullall falla con una carpeta inexistente', () => {
      const r = run('pullall', join(tmpdir(), 'no-existe-xyz'));
      assert.equal(r.status, 1);
      assert.match(r.stderr, /no existe la carpeta/);
    });

    test('devkit list muestra todas las herramientas', () => {
      const out = run('devkit', 'list').stdout;
      assert.match(out, /pullall\s+fetch \+ fast-forward/);
      assert.match(out, /devkit\s+gestiona/);
    });
  });
}

test('las dos implementaciones dan la misma salida', { skip: IMPLS.some((i) => i.skip) }, (t) => {
  const outputs = IMPLS.map((impl) => {
    const s = scenario(t);
    return impl.run('pullall', [s.w]).stdout + impl.run('devkit', ['list']).stdout;
  });
  assert.equal(outputs[1], outputs[0]);
});
