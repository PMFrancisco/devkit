"""pruneall: deletes branches whose remote is gone, when it is safe"""

from __future__ import annotations

import sys

from .cli import entrypoint, git
from .repos import COMMON_HELP, Report, branches, fetch_all, first_line, for_each_repo, parse_args

HELP = f"""
Usage: pruneall [folder] [-j N] [--dry-run]

Fetches, then deletes local branches whose remote branch no longer exists
(usually because the PR was merged), in every git repo. A branch is only
deleted if all its commits are still on some remote, so no work is lost.
Branches with commits that only exist locally (for example, after a squash
merge) are reported but left alone. It never deletes the current branch.
{COMMON_HELP}
  -n, --dry-run  show what would be deleted, without deleting anything
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(list(sys.argv[1:] if argv is None else argv), HELP, dry_run=True)

    def prune(cwd: str, r: Report) -> None:
        e = fetch_all(cwd)
        if e is not None:
            return r.err("fetch failed", e)

        for b in branches(cwd):
            if not b.gone:
                continue
            if b.current:
                r.skip(b.name, "it is the current branch: switchall --default")
                continue
            if not b.safe:
                r.skip(b.name, f"has commits that only exist locally; if not needed: git branch -D {b.name}")
            elif o.dry_run:
                r.todo(b.name, "would be deleted")
            else:
                res = git(["branch", "-D", "--quiet", b.name], cwd)
                if res.code == 0:
                    r.ok(b.name, "deleted")
                else:
                    r.err(b.name, f"could not delete: {first_line(res.stderr)}")

    for_each_repo(o, prune)


if __name__ == "__main__":
    main()
