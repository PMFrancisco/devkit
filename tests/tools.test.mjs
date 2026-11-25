// Black-box tests: the same scenarios run against both the npm and the Python implementation.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IMPLS } from './impls.mjs';
import { scenario, depsScenario, git, L } from './scenario.mjs';

const TOOLS = ['statusall', 'pullall', 'pushall', 'pruneall', 'switchall', 'cleanall'];
const ARGS = { switchall: ['main'] }; // required arguments before [folder]
const SEPARADO = 'se ha separado del remoto: haz rebase o merge a mano';

for (const impl of IMPLS) {
  describe(`[${impl.name}]`, { skip: impl.skip }, () => {
    const run = (tool, ...args) => impl.run(tool, args);

    test('statusall --fetch shows the state of every branch without changing anything', (t) => {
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
        before.replace(/.*refs\/remotes.*\n?/g, ''), 'does not touch local branches');
    });

    test('statusall without --fetch does not contact the remote', (t) => {
      const s = scenario(t);
      const r = run('statusall', s.w);
      assert.match(r.stdout, L('ok', 'main')); // does not know about the new commits yet
      assert.match(r.stdout, L('up', 'sola', '1 commit por subir: pushall')); // does not know it was deleted yet
    });

    test('pullall updates what it can and fails on diverged branches', (t) => {
      const s = scenario(t);
      const r = run('pullall', s.w);
      assert.equal(r.status, 1, 'exits with 1 because grupo/b has diverged');
      assert.match(r.stdout, L('ok', 'main', '+1 commit'));
      assert.match(r.stdout, L('ok', 'dev', '+1 commit'));
      assert.match(r.stdout, L('ok', 'subir', '1 commit por subir: pushall'));
      assert.match(r.stdout, L('skip', 'borrada', 'la rama remota ya no existe: pruneall'));
      assert.match(r.stdout, L('err', 'main', SEPARADO));
      assert.doesNotMatch(r.stdout, /^  \S+ local\b/m, 'ignores branches without upstream');
      assert.equal(git(s.a, 'rev-parse', 'main'), s.head);
      assert.equal(git(s.a, 'rev-parse', 'dev'), s.head);
      assert.ok(r.stdout.indexOf('=== a ===') < r.stdout.indexOf('=== grupo/b ==='), 'stable order');
    });

    test('pushall --dry-run pushes nothing', (t) => {
      const s = scenario(t);
      const remote = git(s.origin, 'rev-parse', 'subir');
      const r = run('pushall', s.w, '--dry-run');
      assert.match(r.stdout, /Simulación \(--dry-run\)/);
      assert.match(r.stdout, L('todo', 'subir', 'subiría 1 commit'));
      assert.equal(git(s.origin, 'rev-parse', 'subir'), remote);
    });

    test('pushall pushes what is ahead and never forces', (t) => {
      const s = scenario(t);
      const bRemote = git(s.origin, 'rev-parse', 'main');
      const r = run('pushall', s.w);
      assert.equal(r.status, 1, 'exits with 1 because grupo/b has diverged');
      assert.match(r.stdout, L('ok', 'subir', '+1 commit'));
      assert.match(r.stdout, L('ok', 'main', '1 commit por bajar: pullall'));
      assert.match(r.stdout, L('err', 'main', SEPARADO));
      assert.equal(git(s.origin, 'rev-parse', 'subir'), git(s.a, 'rev-parse', 'subir'));
      assert.equal(git(s.origin, 'rev-parse', 'main'), bRemote, 'does not force the diverged main');
      assert.throws(() => git(s.origin, 'rev-parse', '--verify', 'borrada'), 'does not recreate deleted branches');
    });

    test('pruneall --dry-run deletes nothing', (t) => {
      const s = scenario(t);
      const r = run('pruneall', s.w, '-n');
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, L('todo', 'borrada', 'se borraría'));
      git(s.a, 'rev-parse', '--verify', 'borrada');
    });

    test('pruneall only deletes branches whose commits are still on the remote', (t) => {
      const s = scenario(t);
      const r = run('pruneall', s.w);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, L('ok', 'borrada', 'borrada'));
      assert.match(r.stdout, L('skip', 'sola', 'tiene commits que solo están en local; si sobra: git branch -D sola'));
      assert.throws(() => git(s.a, 'rev-parse', '--verify', 'refs/heads/borrada'));
      git(s.a, 'rev-parse', '--verify', 'refs/heads/sola');
      git(s.a, 'rev-parse', '--verify', 'refs/heads/local');
    });

    test('pruneall never deletes the current branch', (t) => {
      const s = scenario(t);
      git(s.a, 'checkout', '-q', 'borrada');
      const r = run('pruneall', s.w);
      assert.match(r.stdout, L('skip', 'borrada', 'es la rama actual: switchall --default'));
      git(s.a, 'rev-parse', '--verify', 'refs/heads/borrada');
    });

    test('switchall switches branch and creates the local one if it only exists on the remote', (t) => {
      const s = scenario(t);
      const r = run('switchall', 'dev', s.w);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /=== a ===\n  (?:✔|OK) dev \(desde main\)$/m);
      assert.match(r.stdout, /=== grupo\/b ===\n  (?:✔|OK) dev \(desde main; nueva, sigue a origin\/dev\)$/m);
      assert.equal(git(s.a, 'branch', '--show-current'), 'dev');
      assert.equal(git(s.b, 'branch', '--show-current'), 'dev');
      assert.equal(git(s.b, 'rev-parse', '--abbrev-ref', 'dev@{upstream}'), 'origin/dev');
    });

    test('switchall --default goes back to the default branch and says when commits need pulling', (t) => {
      const s = scenario(t);
      git(s.a, 'switch', '-q', 'dev');
      git(s.b, 'switch', '-q', 'dev');
      const r = run('switchall', '--default', '--fetch', s.w);
      assert.match(r.stdout, /=== a ===\n  (?:✔|OK) main \(desde dev; 1 commit por bajar: pullall\)$/m);
      assert.match(r.stdout, /=== grupo\/b ===\n  (?:✔|OK) main \(desde dev; se ha separado del remoto\)$/m);
      assert.match(r.stdout, /=== autor ===\n  (?:✔|OK) main \(ya estaba\)$/m);
      assert.equal(git(s.a, 'branch', '--show-current'), 'main');
    });

    test('switchall skips repos with uncommitted changes and branches that do not exist', (t) => {
      const s = scenario(t);
      writeFileSync(join(s.a, 'f.txt'), '1');
      git(s.a, 'add', 'f.txt');
      git(s.a, 'commit', '-q', '-m', 'f');
      writeFileSync(join(s.a, 'f.txt'), '2');
      let r = run('switchall', 'dev', s.w);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, L('skip', 'dev', 'hay cambios sin commitear en main: haz commit o stash'));
      assert.equal(git(s.a, 'branch', '--show-current'), 'main');
      r = run('switchall', 'no-existe', s.w);
      assert.match(r.stdout, L('skip', 'no-existe', 'no existe en este repo'));
    });

    test('switchall --dry-run changes nothing', (t) => {
      const s = scenario(t);
      const r = run('switchall', 'dev', s.w, '-n');
      assert.match(r.stdout, L('todo', 'dev', 'cambiaría desde main'));
      assert.match(r.stdout, L('todo', 'dev', 'cambiaría desde main; nueva, sigue a origin/dev'));
      assert.equal(git(s.a, 'branch', '--show-current'), 'main');
      assert.throws(() => git(s.b, 'rev-parse', '--verify', 'refs/heads/dev'));
    });

    test('switchall without a branch asks for the branch or --default', () => {
      const r = run('switchall');
      assert.equal(r.status, 1);
      assert.match(r.stderr, /falta el argumento <rama>/);
    });

    test('cleanall only deletes git-ignored dependencies and caches', (t) => {
      const { w, p } = depsScenario(t);
      const r = run('cleanall', w);
      assert.equal(r.status, 0, r.stderr);
      const gone = (rel) => !existsSync(join(p, rel));
      for (const rel of ['node_modules', 'packages/web/node_modules', '.venv', 'src/__pycache__', 'tests/__pycache__']) {
        assert.ok(gone(rel), `should have deleted ${rel}`);
      }
      for (const rel of ['.env', 'dist/out.js', 'venv/pyvenv.cfg', 'target/debug/bin', 'legacy/node_modules/kept.js',
        'shared/lib.js', 'src/app.py']) {
        assert.ok(!gone(rel), `should not have touched ${rel}`);
      }
      assert.match(r.stdout, L('ok', 'node_modules', '3.9 KB'));
      assert.match(r.stdout, L('ok', 'packages/web/node_modules', '500 B'));
      assert.match(r.stdout, L('ok', '.venv', '1.9 KB'));
      assert.match(r.stdout, L('ok', '__pycache__', '2 carpetas, 200 B'));
      assert.match(r.stdout, L('skip', 'venv', 'git no la ignora: no se toca'));
      assert.match(r.stdout, L('skip', 'legacy/node_modules', 'tiene archivos versionados: no se toca'));
      assert.doesNotMatch(r.stdout, /target|dist|\.env/);
      assert.match(r.stdout, /Total liberado: 6.5 KB\. Para recuperarlas/);
    });

    test('cleanall --build includes dist/ and --dry-run deletes nothing', (t) => {
      const { w, p } = depsScenario(t);
      const r = run('cleanall', w, '--build', '-n');
      assert.match(r.stdout, L('todo', 'dist', 'se borraría, 700 B'));
      assert.match(r.stdout, L('todo', 'node_modules', 'se borraría, 3.9 KB'));
      assert.match(r.stdout, /Total: 7.2 KB \(se liberaría\)/);
      assert.ok(existsSync(join(p, 'node_modules/pkg/index.js')) && existsSync(join(p, 'dist/out.js')));
      run('cleanall', w, '--build');
      assert.ok(!existsSync(join(p, 'dist')));
      assert.match(run('cleanall', w).stdout, /Nada que limpiar/);
    });

    for (const tool of TOOLS) {
      test(`${tool}: -h, invalid options, missing folder and folder without repos`, (t) => {
        const pre = ARGS[tool] ?? [];
        assert.match(run(tool, '-h').stdout, new RegExp(`^Uso: ${tool} `));
        const bad = run(tool, ...pre, '--no-existe');
        assert.equal(bad.status, 1);
        assert.match(bad.stderr, /opción desconocida: --no-existe/);
        assert.match(run(tool, ...pre, '-j', '0').stderr, /-j necesita un número entero mayor que 0/);
        assert.match(run(tool, ...pre, join(tmpdir(), 'no-existe-xyz')).stderr, /no existe la carpeta/);
        assert.match(run(tool, ...pre, '.', 'otra').stderr, /sobra el argumento: otra/);
        const empty = mkdtempSync(join(tmpdir(), 'vacio-'));
        t.after(() => rmSync(empty, { recursive: true }));
        const r = run(tool, ...pre, empty);
        assert.equal(r.status, 0);
        assert.match(r.stdout, /No hay repos git en/);
      });
    }

    test('devkit list shows every tool', () => {
      const out = run('devkit', 'list').stdout;
      for (const tool of ['devkit', ...TOOLS]) assert.match(out, new RegExp(`^  ${tool}\\s+\\S`, 'm'));
    });
  });
}

test('cleanall: both implementations produce exactly the same output', { skip: IMPLS.find((i) => i.skip)?.skip }, (t) => {
  const [npm, py] = IMPLS.map((impl) => {
    const { w } = depsScenario(t);
    return [['-n'], [], ['--build']].map((args) => {
      const r = impl.run('cleanall', [w, ...args]);
      return `$ cleanall ${args.join(' ')} → ${r.status}\n${r.stdout}${r.stderr}`;
    }).join('\n');
  });
  assert.equal(py, npm);
});

test('both implementations produce exactly the same output', { skip: IMPLS.find((i) => i.skip)?.skip }, (t) => {
  const steps = [['statusall'], ['statusall', '--fetch'], ['switchall', 'dev', '-n'], ['switchall', 'dev'],
    ['switchall', '--default'], ['pullall'], ['pushall', '-n'], ['pushall'], ['pruneall', '-n'], ['pruneall'],
    ['switchall', 'no-existe'], ['statusall'], ['devkit', 'list']];
  const [npm, py] = IMPLS.map((impl) => {
    const s = scenario(t);
    return steps.map(([tool, ...args]) => {
      const r = impl.run(tool, [...args, ...(tool === 'devkit' ? [] : [s.w])]);
      return `$ ${tool} ${args.join(' ')} → ${r.status}\n${r.stdout}${r.stderr}`;
    }).join('\n');
  });
  assert.equal(py, npm);
});
