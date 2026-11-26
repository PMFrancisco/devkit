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
const SEPARADO = 'has diverged from the remote: rebase or merge by hand';

for (const impl of IMPLS) {
  describe(`[${impl.name}]`, { skip: impl.skip }, () => {
    const run = (tool, ...args) => impl.run(tool, args);

    test('statusall --fetch shows the state of every branch without changing anything', (t) => {
      const s = scenario(t);
      const before = git(s.a, 'for-each-ref');
      const r = run('statusall', s.w, '--fetch');
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /^=== a === main · clean$/m);
      assert.match(r.stdout, L('down', 'main', '1 commit to pull: pullall'));
      assert.match(r.stdout, L('down', 'dev', '1 commit to pull: pullall'));
      assert.match(r.stdout, L('up', 'ahead', '1 commit to push: pushall'));
      assert.match(r.stdout, L('skip', 'gone', 'remote branch no longer exists: pruneall'));
      assert.match(r.stdout, L('skip', 'unmerged', 'remote branch no longer exists and it has commits that only exist locally'));
      assert.match(r.stdout, L('none', 'local', 'no upstream'));
      assert.match(r.stdout, /^=== group\/b === main · 1 uncommitted change · 1 stash$/m);
      assert.match(r.stdout, L('both', 'main', 'diverged: 1 to push and 1 to pull'));
      assert.equal(git(s.a, 'for-each-ref').replace(/.*refs\/remotes.*\n?/g, ''),
        before.replace(/.*refs\/remotes.*\n?/g, ''), 'does not touch local branches');
    });

    test('statusall without --fetch does not contact the remote', (t) => {
      const s = scenario(t);
      const r = run('statusall', s.w);
      assert.match(r.stdout, L('ok', 'main')); // does not know about the new commits yet
      assert.match(r.stdout, L('up', 'unmerged', '1 commit to push: pushall')); // does not know it was deleted yet
    });

    test('pullall updates what it can and fails on diverged branches', (t) => {
      const s = scenario(t);
      const r = run('pullall', s.w);
      assert.equal(r.status, 1, 'exits with 1 because group/b has diverged');
      assert.match(r.stdout, L('ok', 'main', '+1 commit'));
      assert.match(r.stdout, L('ok', 'dev', '+1 commit'));
      assert.match(r.stdout, L('ok', 'ahead', '1 commit to push: pushall'));
      assert.match(r.stdout, L('skip', 'gone', 'remote branch no longer exists: pruneall'));
      assert.match(r.stdout, L('err', 'main', SEPARADO));
      assert.doesNotMatch(r.stdout, /^  \S+ local\b/m, 'ignores branches without upstream');
      assert.equal(git(s.a, 'rev-parse', 'main'), s.head);
      assert.equal(git(s.a, 'rev-parse', 'dev'), s.head);
      assert.ok(r.stdout.indexOf('=== a ===') < r.stdout.indexOf('=== group/b ==='), 'stable order');
    });

    test('pushall --dry-run pushes nothing', (t) => {
      const s = scenario(t);
      const remote = git(s.origin, 'rev-parse', 'ahead');
      const r = run('pushall', s.w, '--dry-run');
      assert.match(r.stdout, /Dry run \(--dry-run\)/);
      assert.match(r.stdout, L('todo', 'ahead', 'would push 1 commit'));
      assert.equal(git(s.origin, 'rev-parse', 'ahead'), remote);
    });

    test('pushall pushes what is ahead and never forces', (t) => {
      const s = scenario(t);
      const bRemote = git(s.origin, 'rev-parse', 'main');
      const r = run('pushall', s.w);
      assert.equal(r.status, 1, 'exits with 1 because group/b has diverged');
      assert.match(r.stdout, L('ok', 'ahead', '+1 commit'));
      assert.match(r.stdout, L('ok', 'main', '1 commit to pull: pullall'));
      assert.match(r.stdout, L('err', 'main', SEPARADO));
      assert.equal(git(s.origin, 'rev-parse', 'ahead'), git(s.a, 'rev-parse', 'ahead'));
      assert.equal(git(s.origin, 'rev-parse', 'main'), bRemote, 'does not force the diverged main');
      assert.throws(() => git(s.origin, 'rev-parse', '--verify', 'gone'), 'does not recreate deleted branches');
    });

    test('pruneall --dry-run deletes nothing', (t) => {
      const s = scenario(t);
      const r = run('pruneall', s.w, '-n');
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, L('todo', 'gone', 'would be deleted'));
      git(s.a, 'rev-parse', '--verify', 'gone');
    });

    test('pruneall only deletes branches whose commits are still on the remote', (t) => {
      const s = scenario(t);
      const r = run('pruneall', s.w);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, L('ok', 'gone', 'deleted'));
      assert.match(r.stdout, L('skip', 'unmerged', 'has commits that only exist locally; if not needed: git branch -D unmerged'));
      assert.throws(() => git(s.a, 'rev-parse', '--verify', 'refs/heads/gone'));
      git(s.a, 'rev-parse', '--verify', 'refs/heads/unmerged');
      git(s.a, 'rev-parse', '--verify', 'refs/heads/local');
    });

    test('pruneall never deletes the current branch', (t) => {
      const s = scenario(t);
      git(s.a, 'checkout', '-q', 'gone');
      const r = run('pruneall', s.w);
      assert.match(r.stdout, L('skip', 'gone', 'it is the current branch: switchall --default'));
      git(s.a, 'rev-parse', '--verify', 'refs/heads/gone');
    });

    test('switchall switches branch and creates the local one if it only exists on the remote', (t) => {
      const s = scenario(t);
      const r = run('switchall', 'dev', s.w);
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /=== a ===\n  (?:✔|OK) dev \(from main\)$/m);
      assert.match(r.stdout, /=== group\/b ===\n  (?:✔|OK) dev \(from main; new, tracks origin\/dev\)$/m);
      assert.equal(git(s.a, 'branch', '--show-current'), 'dev');
      assert.equal(git(s.b, 'branch', '--show-current'), 'dev');
      assert.equal(git(s.b, 'rev-parse', '--abbrev-ref', 'dev@{upstream}'), 'origin/dev');
    });

    test('switchall --default goes back to the default branch and says when commits need pulling', (t) => {
      const s = scenario(t);
      git(s.a, 'switch', '-q', 'dev');
      git(s.b, 'switch', '-q', 'dev');
      const r = run('switchall', '--default', '--fetch', s.w);
      assert.match(r.stdout, /=== a ===\n  (?:✔|OK) main \(from dev; 1 commit to pull: pullall\)$/m);
      assert.match(r.stdout, /=== group\/b ===\n  (?:✔|OK) main \(from dev; has diverged from the remote\)$/m);
      assert.match(r.stdout, /=== author ===\n  (?:✔|OK) main \(already there\)$/m);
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
      assert.match(r.stdout, L('skip', 'dev', 'uncommitted changes in main: commit or stash them'));
      assert.equal(git(s.a, 'branch', '--show-current'), 'main');
      r = run('switchall', 'does-not-exist', s.w);
      assert.match(r.stdout, L('skip', 'does-not-exist', 'does not exist in this repo'));
    });

    test('switchall --dry-run changes nothing', (t) => {
      const s = scenario(t);
      const r = run('switchall', 'dev', s.w, '-n');
      assert.match(r.stdout, L('todo', 'dev', 'would switch from main'));
      assert.match(r.stdout, L('todo', 'dev', 'would switch from main; new, tracks origin/dev'));
      assert.equal(git(s.a, 'branch', '--show-current'), 'main');
      assert.throws(() => git(s.b, 'rev-parse', '--verify', 'refs/heads/dev'));
    });

    test('switchall without a branch asks for the branch or --default', () => {
      const r = run('switchall');
      assert.equal(r.status, 1);
      assert.match(r.stderr, /missing argument <branch>/);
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
      assert.match(r.stdout, L('ok', '__pycache__', '2 folders, 200 B'));
      assert.match(r.stdout, L('skip', 'venv', 'not ignored by git: left alone'));
      assert.match(r.stdout, L('skip', 'legacy/node_modules', 'has tracked files: left alone'));
      assert.doesNotMatch(r.stdout, /target|dist|\.env/);
      assert.match(r.stdout, /Total freed: 6.5 KB\. To get them back/);
    });

    test('cleanall --build includes dist/ and --dry-run deletes nothing', (t) => {
      const { w, p } = depsScenario(t);
      const r = run('cleanall', w, '--build', '-n');
      assert.match(r.stdout, L('todo', 'dist', 'would be deleted, 700 B'));
      assert.match(r.stdout, L('todo', 'node_modules', 'would be deleted, 3.9 KB'));
      assert.match(r.stdout, /Total: 7.2 KB \(would be freed\)/);
      assert.ok(existsSync(join(p, 'node_modules/pkg/index.js')) && existsSync(join(p, 'dist/out.js')));
      run('cleanall', w, '--build');
      assert.ok(!existsSync(join(p, 'dist')));
      assert.match(run('cleanall', w).stdout, /Nothing to clean/);
    });

    for (const tool of TOOLS) {
      test(`${tool}: -h, invalid options, missing folder and folder without repos`, (t) => {
        const pre = ARGS[tool] ?? [];
        assert.match(run(tool, '-h').stdout, new RegExp(`^Usage: ${tool} `));
        const bad = run(tool, ...pre, '--bogus');
        assert.equal(bad.status, 1);
        assert.match(bad.stderr, /unknown option: --bogus/);
        assert.match(run(tool, ...pre, '-j', '0').stderr, /-j needs an integer greater than 0/);
        assert.match(run(tool, ...pre, join(tmpdir(), 'does-not-exist-xyz')).stderr, /folder not found:/);
        assert.match(run(tool, ...pre, '.', 'extra').stderr, /unexpected argument: extra/);
        const empty = mkdtempSync(join(tmpdir(), 'empty-'));
        t.after(() => rmSync(empty, { recursive: true }));
        const r = run(tool, ...pre, empty);
        assert.equal(r.status, 0);
        assert.match(r.stdout, /No git repos found in/);
      });
    }

    test('devkit help shows the general help, and devkit help <tool> the help of that tool', () => {
      const general = run('devkit', 'help');
      assert.equal(general.status, 0);
      assert.match(general.stdout, /^Usage: devkit <command>/);
      assert.match(general.stdout, /^  help \[tool\]\s+Show the help of a tool$/m);
      assert.equal(run('devkit', '--help').stdout, general.stdout);
      assert.equal(run('devkit').stdout, general.stdout);
      assert.equal(run('devkit', 'help', 'devkit').stdout, general.stdout);
      for (const tool of TOOLS) {
        const viaDevkit = run('devkit', 'help', tool);
        assert.equal(viaDevkit.status, 0, `devkit help ${tool}`);
        assert.equal(viaDevkit.stdout, run(tool, '-h').stdout, `devkit help ${tool}`);
      }
    });

    test('devkit fails with a suggestion on a mistyped command, and on a tool or unknown help topic', () => {
      let r = run('devkit', 'lsit');
      assert.equal(r.status, 1);
      assert.equal(r.stdout, '');
      assert.match(r.stderr, /unknown command: lsit\. Did you mean list\?/);
      assert.match(run('devkit', 'hlep').stderr, /Did you mean help\?/);
      assert.match(run('devkit', 'xyz').stderr, /unknown command: xyz \(run devkit to see the available commands\)/);
      r = run('devkit', 'pullall');
      assert.equal(r.status, 1);
      assert.match(r.stderr, /pullall is not a devkit command: it is a tool, run it directly \(try: pullall -h\)/);
      r = run('devkit', 'help', 'nope');
      assert.equal(r.status, 1);
      assert.match(r.stderr, /unknown tool: nope \(run devkit list to see the available tools\)/);
    });

    test('output uses \\n line endings on every OS (no \\r from Windows text mode)', (t) => {
      const s = scenario(t);
      for (const [tool, ...args] of [['statusall'], ['pullall'], ['devkit', 'list'], ['pullall', '-h']]) {
        const r = run(tool, ...args, ...(tool === 'devkit' || args.includes('-h') ? [] : [s.w]));
        assert.doesNotMatch(r.stdout + r.stderr, /\r/, `${tool} ${args.join(' ')} printed a \\r`);
      }
    });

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
    ['switchall', 'does-not-exist'], ['statusall'], ['devkit', 'list'], ['devkit'], ['devkit', 'help', 'cleanall'],
    ['devkit', 'lsit'], ['devkit', 'pullall'], ['devkit', 'help', 'nope']];
  const [npm, py] = IMPLS.map((impl) => {
    const s = scenario(t);
    return steps.map(([tool, ...args]) => {
      const r = impl.run(tool, [...args, ...(tool === 'devkit' ? [] : [s.w])]);
      return `$ ${tool} ${args.join(' ')} → ${r.status}\n${r.stdout}${r.stderr}`;
    }).join('\n');
  });
  assert.equal(py, npm);
});
