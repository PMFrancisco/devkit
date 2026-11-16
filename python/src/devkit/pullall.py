"""pullall: fetch + fast-forward de todas las ramas de todos los repos"""

from __future__ import annotations

import sys

from .cli import entrypoint, git
from .repos import COMMON_HELP, Report, branches, commits, fetch_all, gone_why, for_each_repo, parse_args

HELP = f"""
Uso: pullall [carpeta] [-j N]

Hace fetch y fast-forward de todas las ramas con upstream en cada repo git.
Nunca hace merges reales ni toca ramas que se han separado del remoto.
{COMMON_HELP}
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(list(sys.argv[1:] if argv is None else argv), HELP)

    def pull(cwd: str, r: Report) -> None:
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
            elif not b.behind:
                r.ok(b.name, f"{commits(b.ahead)} por subir: pushall" if b.ahead else "")
            else:
                if b.current:
                    res = git(["merge", "--ff-only", "--quiet", b.upstream], cwd)
                else:
                    res = git(["fetch", "--quiet", ".", f"{b.upstream}:{b.ref}"], cwd)
                if res.code == 0:
                    r.ok(b.name, f"+{commits(b.behind)}")
                else:
                    r.err(b.name, "tiene cambios locales que lo impiden" if b.current else "no se pudo actualizar")

    for_each_repo(o, pull)


if __name__ == "__main__":
    main()
