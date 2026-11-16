"""statusall: estado de todos los repos: cambios y ramas por subir o bajar"""

from __future__ import annotations

import sys

from .cli import BOTH, DOWN, NONE, UP, dim, entrypoint, git, red, yellow
from .repos import COMMON_HELP, Report, branches, commits, fetch_all, gone_why, for_each_repo, parse_args

HELP = f"""
Uso: statusall [carpeta] [-j N] [--fetch]

Muestra, para cada repo git, la rama actual, los cambios sin commitear,
los stashes y qué ramas tienen commits por subir (pushall) o por bajar (pullall).
No cambia nada.
{COMMON_HELP}
  --fetch     hace fetch antes, para comparar con el estado real del remoto
              (sin él, compara con el último fetch)
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(list(sys.argv[1:] if argv is None else argv), HELP, fetch=True)

    def status(cwd: str, r: Report) -> None:
        if o.fetch:
            e = fetch_all(cwd)
            if e is not None:
                r.err("falló el fetch", e)

        head = git(["symbolic-ref", "-q", "--short", "HEAD"], cwd).stdout
        changes = len([x for x in git(["status", "--porcelain"], cwd).stdout.splitlines() if x])
        stashes = len([x for x in git(["stash", "list"], cwd).stdout.splitlines() if x])
        parts = [
            head or "HEAD separado",
            f"{changes} {'cambio' if changes == 1 else 'cambios'} sin commitear" if changes else "limpio",
        ]
        if stashes:
            parts.append(f"{stashes} {'stash' if stashes == 1 else 'stashes'}")
        r.note = " · ".join(parts)

        for b in branches(cwd):
            if not b.upstream:
                r.line(dim(NONE), b.name, "sin upstream")
            elif b.gone:
                r.skip(b.name, gone_why(b))
            elif b.ahead and b.behind:
                r.line(red(BOTH), b.name, f"se ha separado: {b.ahead} por subir y {b.behind} por bajar")
            elif b.ahead:
                r.line(yellow(UP), b.name, f"{commits(b.ahead)} por subir: pushall")
            elif b.behind:
                r.line(yellow(DOWN), b.name, f"{commits(b.behind)} por bajar: pullall")
            else:
                r.ok(b.name)

    for_each_repo(o, status)


if __name__ == "__main__":
    main()
