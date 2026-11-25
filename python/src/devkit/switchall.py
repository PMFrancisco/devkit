"""switchall: switches every repo to a branch (or to its default branch)"""

from __future__ import annotations

import sys

from .cli import entrypoint, git
from .repos import COMMON_HELP, Report, branches, commits, fetch_all, first_line, for_each_repo, parse_args

HELP = f"""
Usage: switchall <branch> [folder] [-j N] [--fetch] [--dry-run]
       switchall --default [folder] [-j N] [--fetch] [--dry-run]

Switches every git repo to <branch>. If the branch only exists on the remote,
it creates the local one tracking it. With --default, it switches each repo to
its default branch (main, master...). Repos with uncommitted changes are
skipped: changes are never carried from one branch to another.
{COMMON_HELP}
  --default      each repo's default branch, instead of <branch>
  --fetch        fetch first, to see new remote branches
  -n, --dry-run  show what would change, without changing anything
"""


def _exists(cwd: str, ref: str) -> bool:
    return git(["show-ref", "--verify", "--quiet", ref], cwd).code == 0


def default_branch(cwd: str) -> str | None:
    """origin/HEAD if configured; otherwise main or master."""
    head = git(["symbolic-ref", "-q", "--short", "refs/remotes/origin/HEAD"], cwd).stdout
    if head:
        return head.removeprefix("origin/")
    for name in ("main", "master"):
        if _exists(cwd, f"refs/heads/{name}") or _exists(cwd, f"refs/remotes/origin/{name}"):
            return name
    return None


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(
        list(sys.argv[1:] if argv is None else argv), HELP,
        dry_run=True, fetch=True, flags=("--default",),
        args=lambda o: [] if "--default" in o.flags else ["branch"],
    )

    def switch(cwd: str, r: Report) -> None:
        if o.fetch:
            e = fetch_all(cwd)
            if e is not None:
                return r.err("fetch failed", e)
        target = o.args[0] if o.args else default_branch(cwd)
        if not target:
            return r.skip("default branch", "not found: no origin/HEAD, main or master")

        current = git(["symbolic-ref", "-q", "--short", "HEAD"], cwd).stdout
        if current == target:
            return r.ok(target, "already there")
        frm = f"from {current or 'detached HEAD'}"

        local = _exists(cwd, f"refs/heads/{target}")
        remotes = [] if local else [
            x for x in git(["for-each-ref", "--format=%(refname:short)", f"refs/remotes/*/{target}"], cwd)
            .stdout.splitlines() if x
        ]
        if not local and not remotes:
            return r.skip(target, "does not exist in this repo")
        if len(remotes) > 1:
            return r.skip(target, f"exists on several remotes ({', '.join(remotes)}): choose with git switch")

        if git(["status", "--porcelain", "--untracked-files=no"], cwd).stdout:
            return r.skip(target, f"uncommitted changes in {current or 'HEAD'}: commit or stash them")

        created = "" if local else f"; new, tracks {remotes[0]}"
        if o.dry_run:
            return r.todo(target, f"would switch {frm}{created}")

        cmd = ["switch", "--quiet", target] if local else ["switch", "--quiet", "--track", remotes[0]]
        res = git(cmd, cwd)
        if res.code != 0:
            return r.err(target, f"could not switch: {first_line(res.stderr)}")

        # What to do next with this branch, using the same rules as statusall
        b = next((x for x in branches(cwd) if x.name == target), None)
        if not b:
            after = ""
        elif b.ahead and b.behind:
            after = "; has diverged from the remote"
        elif b.behind:
            after = f"; {commits(b.behind)} to pull: pullall"
        elif b.ahead:
            after = f"; {commits(b.ahead)} to push: pushall"
        else:
            after = ""
        r.ok(target, f"{frm}{created}{after}")

    for_each_repo(o, switch)


if __name__ == "__main__":
    main()
