"""pullall: fetch + fast-forward every branch of every repo"""

from __future__ import annotations

import sys

from .cli import entrypoint, git
from .repos import COMMON_HELP, Report, branches, commits, fetch_all, gone_why, for_each_repo, parse_args

HELP = f"""
Usage: pullall [folder] [-j N]

Fetches and fast-forwards every branch with an upstream, in every git repo.
It never makes real merges and never touches branches that have diverged
from the remote.
{COMMON_HELP}
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(list(sys.argv[1:] if argv is None else argv), HELP)

    def pull(cwd: str, r: Report) -> None:
        e = fetch_all(cwd)
        if e is not None:
            return r.err("fetch failed", e)

        for b in branches(cwd):
            if not b.upstream:
                continue
            if b.gone:
                r.skip(b.name, gone_why(b))
            elif b.ahead and b.behind:
                r.err(b.name, "has diverged from the remote: rebase or merge by hand")
            elif not b.behind:
                r.ok(b.name, f"{commits(b.ahead)} to push: pushall" if b.ahead else "")
            else:
                if b.current:
                    res = git(["merge", "--ff-only", "--quiet", b.upstream], cwd)
                else:
                    res = git(["fetch", "--quiet", ".", f"{b.upstream}:{b.ref}"], cwd)
                if res.code == 0:
                    r.ok(b.name, f"+{commits(b.behind)}")
                else:
                    r.err(b.name, "local changes prevent it" if b.current else "could not be updated")

    for_each_repo(o, pull)


if __name__ == "__main__":
    main()
