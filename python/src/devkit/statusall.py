"""statusall: status of every repo: changes and branches to push or pull"""

from __future__ import annotations

import sys

from .cli import BOTH, DOWN, NONE, UP, dim, entrypoint, git, red, yellow
from .repos import COMMON_HELP, Report, branches, commits, fetch_all, gone_why, for_each_repo, parse_args

HELP = f"""
Usage: statusall [folder] [-j N] [--fetch]

Shows, for every git repo, the current branch, uncommitted changes, stashes
and which branches have commits to push (pushall) or to pull (pullall).
It changes nothing.
{COMMON_HELP}
  --fetch     fetch first, to compare against the real state of the remote
              (without it, it compares against the last fetch)
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(list(sys.argv[1:] if argv is None else argv), HELP, fetch=True)

    def status(cwd: str, r: Report) -> None:
        if o.fetch:
            e = fetch_all(cwd)
            if e is not None:
                r.err("fetch failed", e)

        head = git(["symbolic-ref", "-q", "--short", "HEAD"], cwd).stdout
        changes = len([x for x in git(["status", "--porcelain"], cwd).stdout.splitlines() if x])
        stashes = len([x for x in git(["stash", "list"], cwd).stdout.splitlines() if x])
        parts = [
            head or "detached HEAD",
            f"{changes} uncommitted {'change' if changes == 1 else 'changes'}" if changes else "clean",
        ]
        if stashes:
            parts.append(f"{stashes} {'stash' if stashes == 1 else 'stashes'}")
        r.note = " · ".join(parts)

        for b in branches(cwd):
            if not b.upstream:
                r.line(dim(NONE), b.name, "no upstream")
            elif b.gone:
                r.skip(b.name, gone_why(b))
            elif b.ahead and b.behind:
                r.line(red(BOTH), b.name, f"diverged: {b.ahead} to push and {b.behind} to pull")
            elif b.ahead:
                r.line(yellow(UP), b.name, f"{commits(b.ahead)} to push: pushall")
            elif b.behind:
                r.line(yellow(DOWN), b.name, f"{commits(b.behind)} to pull: pullall")
            else:
                r.ok(b.name)

    for_each_repo(o, status)


if __name__ == "__main__":
    main()
