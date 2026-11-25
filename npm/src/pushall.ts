#!/usr/bin/env node
// pushall: pushes branches that are ahead of their remote
import { git } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, commits, goneWhy, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Usage: pushall [folder] [-j N] [--dry-run]

Fetches, then pushes every branch with an upstream that has commits to push,
in every git repo. It never forces: branches that have diverged from the
remote are left as they are. It does not publish branches without an upstream
or recreate deleted branches.
${COMMON_HELP}
  -n, --dry-run  show what would be pushed, without pushing anything
`, { dryRun: true });

await forEachRepo(o, async (dir, r) => {
  const e = await fetchAll(dir);
  if (e !== null) return r.err('fetch failed', e);

  for (const b of await branches(dir)) {
    if (!b.upstream) continue;
    if (b.gone) { r.skip(b.name, goneWhy(b)); continue; }
    if (b.ahead && b.behind) { r.err(b.name, 'has diverged from the remote: rebase or merge by hand'); continue; }
    if (!b.ahead) { r.ok(b.name, b.behind ? `${commits(b.behind)} to pull: pullall` : ''); continue; }
    if (o.dryRun) { r.todo(b.name, `would push ${commits(b.ahead)}`); continue; }

    const res = await git(['push', '--quiet', b.remote, `${b.ref}:${b.remoteRef}`], dir);
    if (res.code === 0) r.ok(b.name, `+${commits(b.ahead)}`);
    else r.err(b.name, `push rejected: ${res.stderr.split('\n')[0] ?? ''}`);
  }
});
