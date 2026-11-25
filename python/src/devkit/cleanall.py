"""cleanall: borra dependencias y cachés (node_modules, .venv…) que git ignora"""

from __future__ import annotations

import os
import stat
import sys

from .cli import INFO, IS_WIN, entrypoint, format_size, git
from .repos import COMMON_HELP, Report, for_each_repo, parse_args

HELP = f"""
Uso: cleanall [carpeta] [-j N] [--build] [--dry-run]

Borra, en cada repo git, las carpetas de dependencias y cachés que se pueden
regenerar, para liberar disco:

  node_modules
  .venv, venv           (solo si son entornos virtuales de Python)
  __pycache__, .pytest_cache, .mypy_cache, .ruff_cache, .tox
  target                (solo si hay un Cargo.toml al lado)

Solo borra una carpeta si git la ignora y no tiene archivos versionados,
así que nunca toca código ni archivos que aún no has commiteado. Tampoco
toca otros archivos ignorados como .env. Nunca sigue enlaces simbólicos.
{COMMON_HELP}
  --build        incluye también dist/ y build/ (salidas de compilación)
  -n, --dry-run  muestra qué borraría y cuánto ocupa, sin borrar nada
"""

GROUPED = {"__pycache__"}  # suelen ser muchas: una sola línea


def _is_venv(d: str) -> bool:
    return os.path.isfile(os.path.join(d, "pyvenv.cfg"))


def _always(_: str) -> bool:
    return True


def rules(build: bool) -> dict:
    """Carpetas regenerables. La condición evita falsos positivos (p. ej. un "target" que no es de Rust)."""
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
    """Enlace simbólico o, en Windows, cualquier reparse point (las junctions de pnpm, por ejemplo)."""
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
    """Carpetas candidatas dentro del repo. No entra en .git, en repos anidados ni en enlaces."""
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
    """Suma de los archivos normales, sin seguir enlaces."""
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
    """Como shutil.rmtree, pero sin seguir nunca enlaces ni junctions (las quita, no su destino)
    y quitando el atributo de solo lectura en Windows."""
    if IS_WIN and not path.startswith("\\\\?\\"):
        path = "\\\\?\\" + os.path.abspath(path)  # rutas largas (node_modules)
    for e in _list(path):
        if _is_link(e):
            try:
                os.rmdir(e.path)  # junction o enlace a carpeta en Windows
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

        # Rutas por stdin (-z): sin problemas de comillas, acentos ni longitud de línea en Windows
        res = git(["check-ignore", "--stdin", "-z"], cwd, "".join(rel(p) + "\0" for p in found))
        ignored = {x for x in res.stdout.split("\0") if x}

        groups: dict = {}  # base → [carpetas, bytes, primera ruta]
        done: list = []  # (nombre, bytes, carpetas)
        for p in found:
            name = rel(p)
            if git(["ls-files", "-z", "--", name], cwd).stdout:
                r.skip(name, "tiene archivos versionados: no se toca")
                continue
            if name not in ignored:
                r.skip(name, "git no la ignora: no se toca")
                continue
            size = size_of(p)
            if not o.dry_run:
                try:
                    remove_tree(p)
                except OSError as e:
                    r.err(name, f"no se pudo borrar: {e}")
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
            what = (f"{count} carpetas, " if count > 1 else "") + format_size(size)
            if o.dry_run:
                r.todo(name, f"se borraría, {what}")
            else:
                r.ok(name, what)

    def total(reports: list) -> None:
        t = sum(r.bytes for r in reports)
        if not t:
            print(f"\n{INFO} Nada que limpiar")
        elif o.dry_run:
            print(f"\n{INFO} Total: {format_size(t)} (se liberaría)")
        else:
            print(
                f"\n{INFO} Total liberado: {format_size(t)}. Para recuperarlas, "
                "reinstala en cada proyecto (npm install, uv sync, cargo build…)"
            )

    for_each_repo(o, clean, total)


if __name__ == "__main__":
    main()
