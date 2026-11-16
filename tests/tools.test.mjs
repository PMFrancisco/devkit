// Tests de caja negra: los mismos escenarios contra la implementación de npm y la de Python.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IMPLS } from './impls.mjs';
import { scenario, git, L } from './scenario.mjs';

const TOOLS = ['statusall', 'pullall', 'pushall', 'pruneall'];
const SEPARADO = 'se ha separado del remoto: haz rebase o merge a mano';

for (const impl of IMPLS) {
  describe(`[${impl.name}]`, { skip: impl.skip }, () => {
    const run = (tool, ...args) => impl.run(tool, args);

    test('statusall --fetch muestra el estado de cada rama sin cambiar nada', (t) => {
      const s = scenario(t);
      const before = git(s.a, 'for-each-ref');
      const r = run('statusall', s.w, '--fetch');
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /^=== a === main · limpio$/m);
      assert.match(r.stdout, L('down', 'main', '1 commit por bajar: pullall'));
      assert.match(r.stdout, L('down', 'dev', '1 commit por bajar: pullall'));
      assert.match(r.stdout, L('up', 'subir', '1 commit por subir: pushall'));
      assert.match(r.stdout, L('skip', 'borrada', 'la rama remota ya no existe: pruneall'));
      assert.match(r.stdout, L('skip', 'sola', 'la rama remota ya no existe y tiene commits que solo están en local'));
      assert.match(r.stdout, L('none', 'local', 'sin upstream'));
      assert.match(r.stdout, /^=== grupo\/b === main · 1 cambio sin commitear · 1 stash$/m);
      assert.match(r.stdout, L('both', 'main', 'se ha separado: 1 por subir y 1 por bajar'));
      assert.equal(git(s.a, 'for-each-ref').replace(/.*refs\/remotes.*\n?/g, ''),
        before.replace(/.*refs\/remotes.*\n?/g, ''), 'no toca las ramas locales');
    });

    test('statusall sin --fetch no contacta con el remoto', (t) => {
      const s = scenario(t);
      const r = run('statusall', s.w);
      assert.match(r.stdout, L('ok', 'main')); // aún no sabe que hay commits nuevos
      assert.match(r.stdout, L('up', 'sola', '1 commit por subir: pushall')); // aún no sabe que se borró
    });

    test('pullall actualiza lo que puede y falla en lo separado', (t) => {
      const s = scenario(t);
      const r = run('pullall', s.w);
      assert.equal(r.status, 1, 'sale con 1 porque grupo/b está separado');
      assert.match(r.stdout, L('ok', 'main', '+1 commit'));
      assert.match(r.stdout, L('ok', 'dev', '+1 commit'));
      assert.match(r.stdout, L('ok', 'subir', '1 commit por subir: pushall'));
      assert.match(r.stdout, L('skip', 'borrada', 'la rama remota ya no existe: pruneall'));
      assert.match(r.stdout, L('err', 'main', SEPARADO));
      assert.doesNotMatch(r.stdout, /^  \S+ local\b/m, 'ignora ramas sin upstream');
      assert.equal(git(s.a, 'rev-parse', 'main'), s.head);
      assert.equal(git(s.a, 'rev-parse', 'dev'), s.head);
      assert.ok(r.stdout.indexOf('=== a ===') < r.stdout.indexOf('=== grupo/b ==='), 'orden estable');
    });

    test('pushall --dry-run no sube nada', (t) => {
      const s = scenario(t);
      const remote = git(s.origin, 'rev-parse', 'subir');
      const r = run('pushall', s.w, '--dry-run');
      assert.match(r.stdout, /Simulación \(--dry-run\)/);
      assert.match(r.stdout, L('todo', 'subir', 'subiría 1 commit'));
      assert.equal(git(s.origin, 'rev-parse', 'subir'), remote);
    });

    test('pushall sube lo que va por delante y nunca fuerza', (t) => {
      const s = scenario(t);
      const bRemote = git(s.origin, 'rev-parse', 'main');
      const r = run('pushall', s.w);
      assert.equal(r.status, 1, 'sale con 1 porque grupo/b está separado');
      assert.match(r.stdout, L('ok', 'subir', '+1 commit'));
      assert.match(r.stdout, L('ok', 'main', '1 commit por bajar: pullall'));
      assert.match(r.stdout, L('err', 'main', SEPARADO));
      assert.equal(git(s.origin, 'rev-parse', 'subir'), git(s.a, 'rev-parse', 'subir'));
      assert.equal(git(s.origin, 'rev-parse', 'main'), bRemote, 'no fuerza el main separado');
      assert.throws(() => git(s.origin, 'rev-parse', '--verify', 'borrada'), 'no recrea ramas borradas');
    });

    test('pruneall --dry-run no borra nada', (t) => {
      const s = scenario(t);
      const r = run('pruneall', s.w, '-n');
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, L('todo', 'borrada', 'se borraría'));
      git(s.a, 'rev-parse', '--verify', 'borrada');
    });

    test('pruneall borra solo las ramas cuyos commits siguen en el remoto', (t) => {
      const s = scenario(t);
      const r = run('pruneall', s.w);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, L('ok', 'borrada', 'borrada'));
      assert.match(r.stdout, L('skip', 'sola', 'tiene commits que solo están en local; si sobra: git branch -D sola'));
      assert.throws(() => git(s.a, 'rev-parse', '--verify', 'refs/heads/borrada'));
      git(s.a, 'rev-parse', '--verify', 'refs/heads/sola');
      git(s.a, 'rev-parse', '--verify', 'refs/heads/local');
    });

    test('pruneall nunca borra la rama actual', (t) => {
      const s = scenario(t);
      git(s.a, 'checkout', '-q', 'borrada');
      const r = run('pruneall', s.w);
      assert.match(r.stdout, L('skip', 'borrada', 'es la rama actual: cambia de rama para borrarla'));
      git(s.a, 'rev-parse', '--verify', 'refs/heads/borrada');
    });

    for (const tool of TOOLS) {
      test(`${tool}: -h, opciones inválidas, carpeta inexistente y carpeta sin repos`, (t) => {
        assert.match(run(tool, '-h').stdout, new RegExp(`^Uso: ${tool} \\[carpeta\\]`));
        const bad = run(tool, '--no-existe');
        assert.equal(bad.status, 1);
        assert.match(bad.stderr, /opción desconocida: --no-existe/);
        assert.match(run(tool, '-j', '0').stderr, /-j necesita un número entero mayor que 0/);
        assert.match(run(tool, join(tmpdir(), 'no-existe-xyz')).stderr, /no existe la carpeta/);
        const empty = mkdtempSync(join(tmpdir(), 'vacio-'));
        t.after(() => rmSync(empty, { recursive: true }));
        const r = run(tool, empty);
        assert.equal(r.status, 0);
        assert.match(r.stdout, /No hay repos git en/);
      });
    }

    test('devkit list muestra todas las herramientas', () => {
      const out = run('devkit', 'list').stdout;
      for (const tool of ['devkit', ...TOOLS]) assert.match(out, new RegExp(`^  ${tool}\\s+\\S`, 'm'));
    });
  });
}

test('las dos implementaciones dan exactamente la misma salida', { skip: IMPLS.find((i) => i.skip)?.skip }, (t) => {
  const steps = [['statusall'], ['statusall', '--fetch'], ['pullall'], ['pushall', '-n'], ['pushall'],
    ['pruneall', '-n'], ['pruneall'], ['statusall'], ['devkit', 'list']];
  const [npm, py] = IMPLS.map((impl) => {
    const s = scenario(t);
    return steps.map(([tool, ...args]) => {
      const r = impl.run(tool, [...args, ...(tool === 'devkit' ? [] : [s.w])]);
      return `$ ${tool} ${args.join(' ')} → ${r.status}\n${r.stdout}${r.stderr}`;
    }).join('\n');
  });
  assert.equal(py, npm);
});
