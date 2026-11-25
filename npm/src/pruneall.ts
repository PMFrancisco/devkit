#!/usr/bin/env node
// pruneall: deletes branches whose remote is gone, when it is safe
import { git } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Usage: pruneall [folder] [-j N] [--dry-run]

Fetches, then deletes local branches whose remote branch no longer exists
(usually because the PR was merged), in every git repo. A branch is only
deleted if all its commits are still on some remote, so no work is lost.
Branches with commits that only exist locally (for example, after a squash
merge) are reported but left alone. It never deletes the current branch.
${COMMON_HELP}
  -n, --dry-run  show what would be deleted, without deleting anything
`, { dryRun: true });

await forEachRepo(o, async (dir, r) => {
  const e = await fetchAll(dir);
  if (e !== null) return r.err('fetch failed', e);

  for (const b of await branches(dir)) {
    if (!b.gone) continue;
    if (b.current) { r.skip(b.name, 'it is the current branch: switchall --default'); continue; }

    if (!b.safe) { r.skip(b.name, `has commits that only exist locally; if not needed: git branch -D ${b.name}`); continue; }
    if (o.dryRun) { r.todo(b.name, 'would be deleted'); continue; }

    const res = await git(['branch', '-D', '--quiet', b.name], dir);
    if (res.code === 0) r.ok(b.name, 'deleted');
    else r.err(b.name, `could not delete: ${res.stderr.split('\n')[0] ?? ''}`);
  }
});
