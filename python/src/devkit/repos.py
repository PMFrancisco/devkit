"""Lógica común de las herramientas *all: argumentos, búsqueda de repos,
estado de las ramas y formato de salida. Espejo de npm/src/repos.ts."""

from __future__ import annotations

import os
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Optional

from .cli import ERR, INFO, OK, SKIP, TODO, bold, dim, fail, git, green, help_if, red, require_git, yellow

COMMON_HELP = """
  [carpeta]   dónde buscar repos, hasta 2 niveles (por defecto, la actual)
  -j N        repos en paralelo (por defecto 8)"""


@dataclass
class Opts:
    root: Path
    jobs: int = 8
    dry_run: bool = False
    fetch: bool = False
    flags: set = field(default_factory=set)   # flags extra de la herramienta (p. ej. --default)
    args: list = field(default_factory=list)  # argumentos delante de la carpeta (p. ej. <rama>)


def parse_args(
    argv: list[str],
    help: str,
    dry_run: bool = False,
    fetch: bool = False,
    flags: tuple = (),
    args: Optional[Callable[[Opts], list]] = None,
) -> Opts:
    """Parsea los argumentos comunes. Solo acepta --dry-run/--fetch/flags si la herramienta los admite.
    args: nombres de los argumentos obligatorios antes de [carpeta]; puede depender de los flags."""
    help_if(argv, help)
    o = Opts(root=Path("."))
    positional: list[str] = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ("-j", "--jobs"):
            i += 1
            try:
                o.jobs = int(argv[i])
                if o.jobs < 1:
                    raise ValueError
            except (IndexError, ValueError):
                fail("-j necesita un número entero mayor que 0")
        elif dry_run and a in ("-n", "--dry-run"):
            o.dry_run = True
        elif fetch and a == "--fetch":
            o.fetch = True
        elif a in flags:
            o.flags.add(a)
        elif a.startswith("-") and a != "-":
            fail(f"opción desconocida: {a} (usa -h para ver la ayuda)")
        else:
            positional.append(a)
        i += 1
    names = args(o) if args else []
    if len(positional) < len(names):
        fail(f"falta el argumento <{names[len(positional)]}> (usa -h para ver la ayuda)")
    o.args, positional = positional[: len(names)], positional[len(names) :]
    if len(positional) > 1:
        fail(f"sobra el argumento: {positional[1]}")
    o.root = Path(positional[0] if positional else ".").resolve()
    if not o.root.exists():
        fail(f"no existe la carpeta {o.root}")
    return o


def _subdirs(d: Path) -> list[Path]:
    try:
        return sorted(e for e in d.iterdir() if e.is_dir() and not e.name.startswith("."))
    except OSError:
        return []


def _is_repo(d: Path) -> bool:
    return (d / ".git").exists()  # dir o archivo (worktrees)


def find_repos(root: Path) -> list[Path]:
    """Repos en root: primero los de nivel 1, luego los de nivel 2."""
    lvl1 = _subdirs(root)
    return [d for d in lvl1 if _is_repo(d)] + [d for p in lvl1 for d in _subdirs(p) if _is_repo(d)]


@dataclass
class Branch:
    ref: str          # refs/heads/dev
    name: str         # dev
    upstream: str     # refs/remotes/origin/dev ("" si no tiene)
    remote: str       # origin
    remote_ref: str   # refs/heads/dev (la rama en el remoto)
    current: bool
    gone: bool = False  # tiene upstream configurado pero ya no existe
    safe: bool = False  # (si gone) todos sus commits siguen en algún remoto: se puede borrar
    ahead: int = 0      # commits locales que no están en el upstream
    behind: int = 0     # commits del upstream que no están en local


def branches(cwd: str) -> list[Branch]:
    current = git(["symbolic-ref", "-q", "HEAD"], cwd).stdout
    fmt = "%(refname)%09%(upstream)%09%(upstream:remotename)%09%(upstream:remoteref)"
    out = git(["for-each-ref", f"--format={fmt}", "refs/heads"], cwd).stdout
    result = []
    for line in filter(None, out.splitlines()):
        ref, upstream, remote, remote_ref = (line.split("\t") + ["", "", ""])[:4]
        b = Branch(ref, ref.removeprefix("refs/heads/"), upstream, remote, remote_ref, ref == current)
        if upstream:
            b.gone = git(["show-ref", "--verify", "--quiet", upstream], cwd).code != 0
            if b.gone:
                contains = ["for-each-ref", "--count=1", "--format=x", "--contains", ref, "refs/remotes"]
                b.safe = git(contains, cwd).stdout != ""
            else:
                counts = git(["rev-list", "--left-right", "--count", f"{ref}...{upstream}"], cwd).stdout
                b.ahead, b.behind = (int(x) for x in counts.split())
        result.append(b)
    return result


def fetch_all(cwd: str) -> str | None:
    """fetch de todos los remotos. Devuelve el error, o None si fue bien."""
    r = git(["fetch", "--all", "--prune", "--quiet"], cwd)
    if r.code == 0:
        return None
    return r.stderr.splitlines()[0] if r.stderr else "error desconocido"


def gone_why(b: Branch) -> str:
    """Explicación común para una rama cuyo remoto ya no existe."""
    if b.safe:
        return "la rama remota ya no existe: pruneall"
    return "la rama remota ya no existe y tiene commits que solo están en local"


def commits(n: int) -> str:
    return "1 commit" if n == 1 else f"{n} commits"


def first_line(s: str) -> str:
    return s.splitlines()[0] if s else ""


@dataclass
class Report:
    """Lo que una herramienta informa de un repo."""

    lines: list[str] = field(default_factory=list)
    note: str = ""
    failed: bool = False
    bytes: int = 0  # espacio liberado (cleanall)

    def line(self, symbol: str, name: str, why: str = "") -> None:
        self.lines.append(f"  {symbol} {name}" + (f" {dim(f'({why})')}" if why else ""))

    def ok(self, name: str, why: str = "") -> None:
        self.line(green(OK), name, why)

    def skip(self, name: str, why: str) -> None:
        self.line(yellow(SKIP), name, why)

    def todo(self, name: str, why: str) -> None:
        self.line(yellow(TODO), name, why)

    def err(self, name: str, why: str) -> None:
        self.failed = True
        self.line(red(ERR), name, why)


def for_each_repo(
    o: Opts, fn: Callable[[str, Report], None], after: Optional[Callable[[list], None]] = None
) -> None:
    """Ejecuta fn en cada repo (en paralelo) e imprime los informes en orden.
    Sale con código 1 si algún repo informó un error."""
    require_git()
    repos = find_repos(o.root)
    if not repos:
        print(f"{INFO} No hay repos git en {o.root}")
        return
    if o.dry_run:
        print(f"{INFO} Simulación (--dry-run): no se cambia nada")

    def run(d: Path) -> Report:
        r = Report()
        try:
            fn(str(d), r)
        except Exception as e:  # noqa: BLE001 - un repo roto no debe parar los demás
            r.err("error inesperado", str(e))
        return r

    failed = False
    reports = []
    # map() devuelve los resultados en orden, según van terminando
    with ThreadPoolExecutor(max_workers=o.jobs) as ex:
        for d, r in zip(repos, ex.map(run, repos)):
            name = os.path.relpath(d, o.root).replace(os.sep, "/")
            print(f"\n{bold(f'=== {name} ===')}" + (f" {dim(r.note)}" if r.note else ""))
            if r.lines:
                print("\n".join(r.lines))
            sys.stdout.flush()
            failed = failed or r.failed
            reports.append(r)
    if after:
        after(reports)
    if failed:
        sys.exit(1)
