"""pushall: pushes branches that are ahead of their remote"""

from __future__ import annotations

import sys

from .cli import entrypoint, git
from .repos import COMMON_HELP, Report, branches, commits, fetch_all, gone_why, first_line, for_each_repo, parse_args

HELP = f"""
Usage: pushall [folder] [-j N] [--dry-run]

Fetches, then pushes every branch with an upstream that has commits to push,
in every git repo. It never forces: branches that have diverged from the
remote are left as they are. It does not publish branches without an upstream
or recreate deleted branches.
{COMMON_HELP}
  -n, --dry-run  show what would be pushed, without pushing anything
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(list(sys.argv[1:] if argv is None else argv), HELP, dry_run=True)

    def push(cwd: str, r: Report) -> None:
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
            elif not b.ahead:
                r.ok(b.name, f"{commits(b.behind)} to pull: pullall" if b.behind else "")
            elif o.dry_run:
                r.todo(b.name, f"would push {commits(b.ahead)}")
            else:
                res = git(["push", "--quiet", b.remote, f"{b.ref}:{b.remote_ref}"], cwd)
                if res.code == 0:
                    r.ok(b.name, f"+{commits(b.ahead)}")
                else:
                    r.err(b.name, f"push rejected: {first_line(res.stderr)}")

    for_each_repo(o, push)


if __name__ == "__main__":
    main()
