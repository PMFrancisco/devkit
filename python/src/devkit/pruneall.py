"""pruneall: borra las ramas cuyo remoto ya no existe, si es seguro"""

from __future__ import annotations

import sys

from .cli import entrypoint, git
from .repos import COMMON_HELP, Report, branches, fetch_all, first_line, for_each_repo, parse_args

HELP = f"""
Uso: pruneall [carpeta] [-j N] [--dry-run]

Hace fetch y borra las ramas locales cuya rama remota ya no existe (normalmente,
porque se mergeó el PR), en cada repo git. Solo borra una rama si todos sus
commits siguen en algún remoto, así que no se pierde trabajo. Las que tienen
commits que solo existen en local (por ejemplo, tras un squash merge) se avisan
pero no se tocan. Nunca borra la rama actual.
{COMMON_HELP}
  -n, --dry-run  muestra qué borraría, sin borrar nada
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    o = parse_args(list(sys.argv[1:] if argv is None else argv), HELP, dry_run=True)

    def prune(cwd: str, r: Report) -> None:
        e = fetch_all(cwd)
        if e is not None:
            return r.err("falló el fetch", e)

        for b in branches(cwd):
            if not b.gone:
                continue
            if b.current:
                r.skip(b.name, "es la rama actual: cambia de rama para borrarla")
                continue
            if not b.safe:
                r.skip(b.name, f"tiene commits que solo están en local; si sobra: git branch -D {b.name}")
            elif o.dry_run:
                r.todo(b.name, "se borraría")
            else:
                res = git(["branch", "-D", "--quiet", b.name], cwd)
                if res.code == 0:
                    r.ok(b.name, "borrada")
                else:
                    r.err(b.name, f"no se pudo borrar: {first_line(res.stderr)}")

    for_each_repo(o, prune)


if __name__ == "__main__":
    main()
