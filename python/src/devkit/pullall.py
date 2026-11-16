"""pullall: fetch + fast-forward de todas las ramas de todos los repos"""

from __future__ import annotations

import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from .cli import ERR, entrypoint, INFO, OK, SKIP, bold, dim, fail, git, green, help_if, red, require_git, yellow

HELP = """
Uso: pullall [carpeta] [-j N]

Hace fetch y fast-forward de todas las ramas con upstream en cada repo git
que haya en [carpeta] (por defecto, la actual), hasta 2 niveles de profundidad.
Nunca hace merges reales ni toca ramas con cambios divergentes.

  -j N   repos en paralelo (por defecto 8)
"""


def subdirs(d: Path) -> list[Path]:
    try:
        return sorted(e for e in d.iterdir() if e.is_dir() and not e.name.startswith("."))
    except OSError:
        return []


def is_repo(d: Path) -> bool:
    return (d / ".git").exists()  # dir o archivo (worktrees)


def update(d: Path) -> list[str]:
    out: list[str] = []
    cwd = str(d)

    def ok(n: str) -> None:
        out.append(f"  {green(OK)} {n}")

    def ko(n: str, why: str) -> None:
        out.append(f"  {red(ERR)} {n} {dim(f'({why})')}")

    f = git(["fetch", "--all", "--prune", "--quiet"], cwd)
    if f.code != 0:
        first = f.stderr.splitlines()[0] if f.stderr else ""
        return [f"  {red(ERR)} falló el fetch {dim(first)}"]

    current = git(["symbolic-ref", "-q", "HEAD"], cwd).stdout
    refs = git(["for-each-ref", "--format=%(refname) %(upstream)", "refs/heads"], cwd).stdout

    for line in filter(None, refs.splitlines()):
        ref, _, up = line.partition(" ")
        name = ref.removeprefix("refs/heads/")
        if not up:
            continue
        if git(["show-ref", "--verify", "--quiet", up], cwd).code != 0:
            out.append(f"  {yellow(SKIP)} {name} {dim('(la rama remota ya no existe)')}")
            continue
        if ref == current:
            if git(["merge", "--ff-only", "--quiet", up], cwd).code == 0:
                ok(name)
            else:
                ko(name, "no es fast-forward o tiene cambios locales")
        elif git(["fetch", "--quiet", ".", f"{up}:{ref}"], cwd).code == 0:
            ok(name)
        else:
            ko(name, "se ha separado del remoto")
    return out


@entrypoint
def main(argv: list[str] | None = None) -> None:
    argv = list(sys.argv[1:] if argv is None else argv)
    help_if(argv, HELP)

    jobs = 8
    if "-j" in argv:
        i = argv.index("-j")
        try:
            jobs = max(1, int(argv[i + 1]))
        except (IndexError, ValueError):
            jobs = 1
        del argv[i : i + 2]

    root = Path(argv[0] if argv else ".").resolve()
    if not root.exists():
        fail(f"no existe la carpeta {root}")
    require_git()

    lvl1 = subdirs(root)
    repos = [d for d in lvl1 if is_repo(d)] + [d for p in lvl1 for d in subdirs(p) if is_repo(d)]
    if not repos:
        print(f"{INFO} No hay repos git en {root}")
        return

    # map() devuelve los resultados en orden, según van terminando
    with ThreadPoolExecutor(max_workers=jobs) as ex:
        for d, out in zip(repos, ex.map(update, repos)):
            print(f"\n{bold('=== ' + os.path.relpath(d, root).replace(os.sep, '/') + ' ===')}")
            if out:
                print("\n".join(out))
            sys.stdout.flush()


if __name__ == "__main__":
    main()
