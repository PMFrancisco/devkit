"""pushall: push de las ramas que van por delante del remoto"""

from __future__ import annotations

import sys

from .cli import entrypoint, git
from .repos import COMMON_HELP, Report, branches, commits, fetch_all, gone_why, first_line, for_each_repo, parse_args

HELP = f"""
Uso: pushall [carpeta] [-j N] [--dry-run]

Hace fetch y luego push de cada rama con upstream que tenga commits por subir,
en cada repo git. Nunca fuerza: las ramas que se han separado del remoto se
quedan como están. No publica ramas sin upstream ni recrea ramas borradas.
{COMMON_HELP}
  -n, --dry-run  muestra qué subiría, sin subir nada
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(list(sys.argv[1:] if argv is None else argv), HELP, dry_run=True)

    def push(cwd: str, r: Report) -> None:
        e = fetch_all(cwd)
        if e is not None:
            return r.err("falló el fetch", e)

        for b in branches(cwd):
            if not b.upstream:
                continue
            if b.gone:
                r.skip(b.name, gone_why(b))
            elif b.ahead and b.behind:
                r.err(b.name, "se ha separado del remoto: haz rebase o merge a mano")
            elif not b.ahead:
                r.ok(b.name, f"{commits(b.behind)} por bajar: pullall" if b.behind else "")
            elif o.dry_run:
                r.todo(b.name, f"subiría {commits(b.ahead)}")
            else:
                res = git(["push", "--quiet", b.remote, f"{b.ref}:{b.remote_ref}"], cwd)
                if res.code == 0:
                    r.ok(b.name, f"+{commits(b.ahead)}")
                else:
                    r.err(b.name, f"push rechazado: {first_line(res.stderr)}")

    for_each_repo(o, push)


if __name__ == "__main__":
    main()
