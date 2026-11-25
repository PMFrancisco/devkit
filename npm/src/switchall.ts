#!/usr/bin/env node
// switchall: switches every repo to a branch (or to its default branch)
import { git } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, commits, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Usage: switchall <branch> [folder] [-j N] [--fetch] [--dry-run]
       switchall --default [folder] [-j N] [--fetch] [--dry-run]

Switches every git repo to <branch>. If the branch only exists on the remote,
it creates the local one tracking it. With --default, it switches each repo to
its default branch (main, master...). Repos with uncommitted changes are
skipped: changes are never carried from one branch to another.
${COMMON_HELP}
  --default      each repo's default branch, instead of <branch>
  --fetch        fetch first, to see new remote branches
  -n, --dry-run  show what would change, without changing anything
`, { dryRun: true, fetch: true, flags: ['--default'], args: (o) => (o.flags.has('--default') ? [] : ['branch']) });

const exists = async (dir: string, ref: string) => (await git(['show-ref', '--verify', '--quiet', ref], dir)).code === 0;

/** origin/HEAD if configured; otherwise main or master. */
async function defaultBranch(dir: string): Promise<string | null> {
  const head = (await git(['symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD'], dir)).stdout;
  if (head) return head.replace(/^origin\//, '');
  for (const name of ['main', 'master']) {
    if ((await exists(dir, `refs/heads/${name}`)) || (await exists(dir, `refs/remotes/origin/${name}`))) return name;
  }
  return null;
}

await forEachRepo(o, async (dir, r) => {
  if (o.fetch) {
    const e = await fetchAll(dir);
    if (e !== null) return r.err('fetch failed', e);
  }
  const target = o.args[0] ?? (await defaultBranch(dir));
  if (!target) return r.skip('default branch', 'not found: no origin/HEAD, main or master');

  const current = (await git(['symbolic-ref', '-q', '--short', 'HEAD'], dir)).stdout;
  if (current === target) return r.ok(target, 'already there');
  const from = `from ${current || 'detached HEAD'}`;

  const local = await exists(dir, `refs/heads/${target}`);
  const remotes = local ? [] : (await git(['for-each-ref', '--format=%(refname:short)', `refs/remotes/*/${target}`], dir))
    .stdout.split('\n').filter(Boolean);
  if (!local && !remotes.length) return r.skip(target, 'does not exist in this repo');
  if (remotes.length > 1) return r.skip(target, `exists on several remotes (${remotes.join(', ')}): choose with git switch`);

  if ((await git(['status', '--porcelain', '--untracked-files=no'], dir)).stdout) {
    return r.skip(target, `uncommitted changes in ${current || 'HEAD'}: commit or stash them`);
  }

  const created = local ? '' : `; new, tracks ${remotes[0]}`;
  if (o.dryRun) return r.todo(target, `would switch ${from}${created}`);

  const res = await git(local ? ['switch', '--quiet', target] : ['switch', '--quiet', '--track', remotes[0]!], dir);
  if (res.code !== 0) return r.err(target, `could not switch: ${res.stderr.split('\n')[0] ?? ''}`);

  // What to do next with this branch, using the same rules as statusall
  const b = (await branches(dir)).find((x) => x.name === target);
  const next = !b ? ''
    : b.ahead && b.behind ? '; has diverged from the remote'
    : b.behind ? `; ${commits(b.behind)} to pull: pullall`
    : b.ahead ? `; ${commits(b.ahead)} to push: pushall`
    : '';
  r.ok(target, `${from}${created}${next}`);
});
