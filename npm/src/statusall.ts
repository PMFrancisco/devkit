#!/usr/bin/env node
// statusall: status of every repo: changes and branches to push or pull
import { git, sym, c } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, commits, goneWhy, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Usage: statusall [folder] [-j N] [--fetch]

Shows, for every git repo, the current branch, uncommitted changes, stashes
and which branches have commits to push (pushall) or to pull (pullall).
It changes nothing.
${COMMON_HELP}
  --fetch     fetch first, to compare against the real state of the remote
              (without it, it compares against the last fetch)
`, { fetch: true });

await forEachRepo(o, async (dir, r) => {
  if (o.fetch) {
    const e = await fetchAll(dir);
    if (e !== null) r.err('fetch failed', e);
  }

  const head = (await git(['symbolic-ref', '-q', '--short', 'HEAD'], dir)).stdout;
  const changes = (await git(['status', '--porcelain'], dir)).stdout.split('\n').filter(Boolean).length;
  const stashes = (await git(['stash', 'list'], dir)).stdout.split('\n').filter(Boolean).length;
  r.note = [
    head || 'detached HEAD',
    changes ? `${changes} uncommitted ${changes === 1 ? 'change' : 'changes'}` : 'clean',
    ...(stashes ? [`${stashes} ${stashes === 1 ? 'stash' : 'stashes'}`] : []),
  ].join(' · ');

  for (const b of await branches(dir)) {
    if (!b.upstream) r.line(c.dim(sym.none), b.name, 'no upstream');
    else if (b.gone) r.skip(b.name, goneWhy(b));
    else if (b.ahead && b.behind) r.line(c.red(sym.both), b.name, `diverged: ${b.ahead} to push and ${b.behind} to pull`);
    else if (b.ahead) r.line(c.yellow(sym.up), b.name, `${commits(b.ahead)} to push: pushall`);
    else if (b.behind) r.line(c.yellow(sym.down), b.name, `${commits(b.behind)} to pull: pullall`);
    else r.ok(b.name);
  }
});
