"""switchall: cambia todos los repos a una rama (o a la de por defecto)"""

from __future__ import annotations

import sys

from .cli import entrypoint, git
from .repos import COMMON_HELP, Report, branches, commits, fetch_all, first_line, for_each_repo, parse_args

HELP = f"""
Uso: switchall <rama> [carpeta] [-j N] [--fetch] [--dry-run]
     switchall --default [carpeta] [-j N] [--fetch] [--dry-run]

Cambia cada repo git a <rama>. Si la rama solo existe en el remoto, crea la
local siguiéndolo. Con --default, cambia a la rama por defecto de cada repo
(main, master...). Se salta los repos con cambios sin commitear: nunca se los
lleva de una rama a otra.
{COMMON_HELP}
  --default      la rama por defecto de cada repo, en vez de <rama>
  --fetch        hace fetch antes, para ver las ramas remotas nuevas
  -n, --dry-run  muestra qué cambiaría, sin cambiar nada
"""


def _exists(cwd: str, ref: str) -> bool:
    return git(["show-ref", "--verify", "--quiet", ref], cwd).code == 0


def default_branch(cwd: str) -> str | None:
    """origin/HEAD si está configurado; si no, main o master."""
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
        args=lambda o: [] if "--default" in o.flags else ["rama"],
    )

    def switch(cwd: str, r: Report) -> None:
        if o.fetch:
            e = fetch_all(cwd)
            if e is not None:
                return r.err("falló el fetch", e)
        target = o.args[0] if o.args else default_branch(cwd)
        if not target:
            return r.skip("rama por defecto", "no se encuentra: ni origin/HEAD, ni main, ni master")

        current = git(["symbolic-ref", "-q", "--short", "HEAD"], cwd).stdout
        if current == target:
            return r.ok(target, "ya estaba")
        frm = f"desde {current or 'HEAD separado'}"

        local = _exists(cwd, f"refs/heads/{target}")
        remotes = [] if local else [
            x for x in git(["for-each-ref", "--format=%(refname:short)", f"refs/remotes/*/{target}"], cwd)
            .stdout.splitlines() if x
        ]
        if not local and not remotes:
            return r.skip(target, "no existe en este repo")
        if len(remotes) > 1:
            return r.skip(target, f"está en varios remotos ({', '.join(remotes)}): elige con git switch")

        if git(["status", "--porcelain", "--untracked-files=no"], cwd).stdout:
            return r.skip(target, f"hay cambios sin commitear en {current or 'HEAD'}: haz commit o stash")

        created = "" if local else f"; nueva, sigue a {remotes[0]}"
        if o.dry_run:
            return r.todo(target, f"cambiaría {frm}{created}")

        cmd = ["switch", "--quiet", target] if local else ["switch", "--quiet", "--track", remotes[0]]
        res = git(cmd, cwd)
        if res.code != 0:
            return r.err(target, f"no se pudo cambiar: {first_line(res.stderr)}")

        # Qué toca después con esta rama, con el mismo criterio que statusall
        b = next((x for x in branches(cwd) if x.name == target), None)
        if not b:
            after = ""
        elif b.ahead and b.behind:
            after = "; se ha separado del remoto"
        elif b.behind:
            after = f"; {commits(b.behind)} por bajar: pullall"
        elif b.ahead:
            after = f"; {commits(b.ahead)} por subir: pushall"
        else:
            after = ""
        r.ok(target, f"{frm}{created}{after}")

    for_each_repo(o, switch)


if __name__ == "__main__":
    main()
