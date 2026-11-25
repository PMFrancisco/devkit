#!/usr/bin/env node
// pullall: fetch + fast-forward every branch of every repo
import { git } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, commits, goneWhy, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Usage: pullall [folder] [-j N]

Fetches and fast-forwards every branch with an upstream, in every git repo.
It never makes real merges and never touches branches that have diverged
from the remote.
${COMMON_HELP}
`);

await forEachRepo(o, async (dir, r) => {
  const e = await fetchAll(dir);
  if (e !== null) return r.err('fetch failed', e);

  for (const b of await branches(dir)) {
    if (!b.upstream) continue;
    if (b.gone) { r.skip(b.name, goneWhy(b)); continue; }
    if (b.ahead && b.behind) { r.err(b.name, 'has diverged from the remote: rebase or merge by hand'); continue; }
    if (!b.behind) { r.ok(b.name, b.ahead ? `${commits(b.ahead)} to push: pushall` : ''); continue; }

    const res = b.current
      ? await git(['merge', '--ff-only', '--quiet', b.upstream], dir)
      : await git(['fetch', '--quiet', '.', `${b.upstream}:${b.ref}`], dir);
    if (res.code === 0) r.ok(b.name, `+${commits(b.behind)}`);
    else r.err(b.name, b.current ? 'local changes prevent it' : 'could not be updated');
  }
});
