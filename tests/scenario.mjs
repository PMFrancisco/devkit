// Test scenario covering every case the tools handle.
//
//   origin.git            shared remote
//   a/          (level 1) main and dev behind; "ahead" has 1 commit to push
//                         gone: remote deleted, commits on the remote → safe to delete
//                         unmerged: remote deleted, 1 local-only commit → NOT safe to delete
//                         local: no upstream
//   group/b/    (level 2) main diverged from the remote · 1 uncommitted change · 1 stash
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
  const origin = join(w, 'origin.git'), author = join(w, 'author'), a = join(w, 'a'), b = join(w, 'group', 'b');

  git(w, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(w, 'clone', '-q', 'origin.git', 'author');
  commit(author, 'initial');
  git(author, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:dev', 'HEAD:gone', 'HEAD:unmerged', 'HEAD:ahead');

  git(w, 'clone', '-q', 'origin.git', 'a');
  for (const br of ['dev', 'gone', 'unmerged', 'ahead']) git(a, 'branch', '-q', '--track', br, `origin/${br}`);
  git(a, 'branch', '-q', 'local');
  git(a, 'checkout', '-q', 'unmerged'); commit(a, 'trabajo sin ahead');
  git(a, 'checkout', '-q', 'ahead'); commit(a, 'para ahead');
  git(a, 'checkout', '-q', 'main');

  git(w, 'clone', '-q', 'origin.git', join('group', 'b'));
  commit(b, 'local'); // b's main will diverge from the remote
  writeFileSync(join(b, 'temp.txt'), 'x'); git(b, 'stash', 'push', '-q', '-u');
  writeFileSync(join(b, 'new.txt'), 'x');

  commit(author, 'new');
  git(author, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:dev', ':gone', ':unmerged');

  return { w, origin, a, b, head: git(author, 'rev-parse', 'HEAD') };
}

// Regex for one output line, accepting both the Unicode symbols and their ASCII fallback.
const SYM = { ok: '✔|OK', err: '✘|X', skip: '-', up: '↑|\\^', down: '↓|v', both: '↕|<>', todo: '→|>', none: '·|\\.' };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const L = (sym, name, why) =>
  new RegExp(`^  (?:${SYM[sym]}) ${esc(name)}${why === undefined ? '$' : ` \\(${esc(why)}\\)$`}`, 'm');

/**
 * Repo with dependencies and caches for cleanall.
 *   deleted:      node_modules/, packages/web/node_modules/, .venv/, src/__pycache__/, tests/__pycache__/
 *   with --build: dist/
 *   never:        .env (ignored, but not a dependency) · venv/ (not ignored by git) · target/ (no Cargo.toml)
 *                 legacy/node_modules/ (has tracked files) · shared/ (target of a link inside node_modules)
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
  git(p, 'commit', '-q', '-m', 'initial');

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
  // Link to code outside node_modules (as pnpm and workspaces create): must never be followed
  symlinkSync(join(p, 'shared'), join(p, 'node_modules', 'shared-link'), 'junction');
  return { w, p };
}
