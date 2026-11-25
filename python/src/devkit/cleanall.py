"""cleanall: deletes git-ignored dependencies and caches (node_modules, .venv…)"""

from __future__ import annotations

import os
import stat
import sys

from .cli import INFO, IS_WIN, entrypoint, format_size, git
from .repos import COMMON_HELP, Report, for_each_repo, parse_args

HELP = f"""
Usage: cleanall [folder] [-j N] [--build] [--dry-run]

Deletes, in every git repo, the dependency and cache folders that can be
regenerated, to free up disk space:

  node_modules
  .venv, venv           (only if they are Python virtual environments)
  __pycache__, .pytest_cache, .mypy_cache, .ruff_cache, .tox
  target                (only if there is a Cargo.toml next to it)

A folder is only deleted if git ignores it and it has no tracked files, so it
never touches code or files you have not committed yet. It does not touch
other ignored files such as .env either. It never follows symbolic links.
{COMMON_HELP}
  --build        also include dist/ and build/ (build outputs)
  -n, --dry-run  show what would be deleted and how much space it takes,
                 without deleting anything
"""

GROUPED = {"__pycache__"}  # usually many of them: report as one line


def _is_venv(d: str) -> bool:
    return os.path.isfile(os.path.join(d, "pyvenv.cfg"))


def _always(_: str) -> bool:
    return True


def rules(build: bool) -> dict:
    """Regenerable folders. The condition avoids false positives (e.g. a "target" folder that is not Rust's)."""
    r = {
        "node_modules": _always,
        ".venv": _is_venv,
        "venv": _is_venv,
        "__pycache__": _always,
        ".pytest_cache": _always,
        ".mypy_cache": _always,
        ".ruff_cache": _always,
        ".tox": _always,
        "target": lambda d: os.path.isfile(os.path.join(d, "..", "Cargo.toml")),
    }
    if build:
        r.update(dist=_always, build=_always)
    return r


def _is_link(e: os.DirEntry) -> bool:
    """Symlink or, on Windows, any reparse point (pnpm junctions, for example)."""
    if e.is_symlink():
        return True
    if IS_WIN:
        try:
            attrs = e.stat(follow_symlinks=False).st_file_attributes  # type: ignore[attr-defined]
            return bool(attrs & stat.FILE_ATTRIBUTE_REPARSE_POINT)  # type: ignore[attr-defined]
        except OSError:
            return True
    return False


def _list(d: str) -> list:
    try:
        with os.scandir(d) as it:
            return sorted(it, key=lambda e: e.name)
    except OSError:
        return []


def _is_dir(e: os.DirEntry) -> bool:
    return not _is_link(e) and e.is_dir(follow_symlinks=False)


def find(root: str, rule: dict) -> list[str]:
    """Candidate folders inside the repo. Never descends into .git, nested repos or links."""
    out: list[str] = []

    def walk(d: str) -> None:
        for e in _list(d):
            if e.name == ".git" or not _is_dir(e):
                continue
            if e.name in rule and rule[e.name](e.path):
                out.append(e.path)
            elif not os.path.exists(os.path.join(e.path, ".git")):
                walk(e.path)

    walk(root)
    return out


def size_of(d: str) -> int:
    """Total size of regular files, without following links."""
    total = 0
    for e in _list(d):
        if _is_dir(e):
            total += size_of(e.path)
        elif not _is_link(e) and e.is_file(follow_symlinks=False):
            try:
                total += e.stat(follow_symlinks=False).st_size
            except OSError:
                pass
    return total


def remove_tree(path: str) -> None:
    """Like shutil.rmtree, but never follows links or junctions (removes the link, not its target)
    and clears the read-only attribute on Windows."""
    if IS_WIN and not path.startswith("\\\\?\\"):
        path = "\\\\?\\" + os.path.abspath(path)  # long paths (node_modules)
    for e in _list(path):
        if _is_link(e):
            try:
                os.rmdir(e.path)  # junction or directory symlink on Windows
            except OSError:
                os.unlink(e.path)
        elif e.is_dir(follow_symlinks=False):
            remove_tree(e.path)
        else:
            try:
                os.unlink(e.path)
            except PermissionError:
                os.chmod(e.path, stat.S_IWRITE)
                os.unlink(e.path)
    os.rmdir(path)


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(list(sys.argv[1:] if argv is None else argv), HELP, dry_run=True, flags=("--build",))
    rule = rules("--build" in o.flags)

    def clean(cwd: str, r: Report) -> None:
        found = find(cwd, rule)
        if not found:
            return

        def rel(p: str) -> str:
            return os.path.relpath(p, cwd).replace(os.sep, "/")

        # Paths via stdin (-z): no issues with quoting, non-ASCII names or Windows command-line length
        res = git(["check-ignore", "--stdin", "-z"], cwd, "".join(rel(p) + "\0" for p in found))
        ignored = {x for x in res.stdout.split("\0") if x}

        groups: dict = {}  # base name → [folders, bytes, first path]
        done: list = []  # (name, bytes, folders)
        for p in found:
            name = rel(p)
            if git(["ls-files", "-z", "--", name], cwd).stdout:
                r.skip(name, "has tracked files: left alone")
                continue
            if name not in ignored:
                r.skip(name, "not ignored by git: left alone")
                continue
            size = size_of(p)
            if not o.dry_run:
                try:
                    remove_tree(p)
                except OSError as e:
                    r.err(name, f"could not delete: {e}")
                    continue
            r.bytes += size
            base = os.path.basename(p)
            if base in GROUPED:
                g = groups.setdefault(base, [0, 0, name])
                g[0] += 1
                g[1] += size
            else:
                done.append((name, size, 1))
        for base, (count, size, first) in groups.items():
            done.append((base if count > 1 else first, size, count))

        for name, size, count in done:
            what = (f"{count} folders, " if count > 1 else "") + format_size(size)
            if o.dry_run:
                r.todo(name, f"would be deleted, {what}")
            else:
                r.ok(name, what)

    def total(reports: list) -> None:
        t = sum(r.bytes for r in reports)
        if not t:
            print(f"\n{INFO} Nothing to clean")
        elif o.dry_run:
            print(f"\n{INFO} Total: {format_size(t)} (would be freed)")
        else:
            print(
                f"\n{INFO} Total freed: {format_size(t)}. To get them back, "
                "reinstall in each project (npm install, uv sync, cargo build…)"
            )

    for_each_repo(o, clean, total)


if __name__ == "__main__":
    main()
