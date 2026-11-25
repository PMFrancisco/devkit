"""Utilidades comunes para todas las herramientas (solo biblioteca estándar)."""

from __future__ import annotations

import os
import subprocess
import sys
from dataclasses import dataclass
from typing import NoReturn

IS_WIN = sys.platform == "win32"

# Forzar UTF-8 en la salida: en Windows la consola puede usar otra codificación
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[union-attr]
    except AttributeError:
        pass

# La consola clásica de Windows no siempre pinta bien ✔/✘: ahí usamos ASCII.
_UNICODE = not IS_WIN or bool(os.environ.get("WT_SESSION") or os.environ.get("TERM_PROGRAM"))
if _UNICODE:
    OK, ERR, SKIP, INFO, UP, DOWN, BOTH, TODO, NONE = "✔", "✘", "-", "ℹ", "↑", "↓", "↕", "→", "·"
else:
    OK, ERR, SKIP, INFO, UP, DOWN, BOTH, TODO, NONE = "OK", "X", "-", "i", "^", "v", "<>", ">", "."

_COLOR = sys.stdout.isatty() and not os.environ.get("NO_COLOR")
if _COLOR and IS_WIN:
    os.system("")  # activa las secuencias ANSI en la consola de Windows


def _paint(code: int):
    return lambda s: f"\x1b[{code}m{s}\x1b[0m" if _COLOR else str(s)


green, red, yellow, dim, bold = _paint(32), _paint(31), _paint(33), _paint(2), _paint(1)


@dataclass
class RunResult:
    code: int
    stdout: str
    stderr: str


def git(args: list[str], cwd: str | None = None, input: str | None = None) -> RunResult:
    """Ejecuta git sin shell (igual en todos los SO). Nunca lanza excepción."""
    # GIT_TERMINAL_PROMPT=0: si faltan credenciales, falla en vez de quedarse esperando
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    try:
        p = subprocess.run(
            ["git", *args], cwd=cwd, env=env, capture_output=True, text=True, input=input or "",
            encoding="utf-8", errors="replace",
        )
    except OSError as e:
        return RunResult(-1, "", str(e))
    return RunResult(p.returncode, p.stdout.strip(), p.stderr.strip())


def format_size(n: int) -> str:
    """1536 → "1.5 KB". Trunca (no redondea) para dar lo mismo que la versión de npm."""
    if n < 1024:
        return f"{n} B"
    units = ["KB", "MB", "GB", "TB"]
    k, div = 0, 1024
    while k < len(units) - 1 and n >= div * 1024:
        div *= 1024
        k += 1
    tenths = n * 10 // div
    return f"{tenths // 10}.{tenths % 10} {units[k]}" if tenths < 100 else f"{n // div} {units[k]}"


def require_git() -> None:
    if git(["--version"]).code != 0:
        fail("git no está instalado o no está en el PATH")


def fail(msg: str, code: int = 1) -> NoReturn:
    print(f"{red(ERR)} {msg}", file=sys.stderr)
    sys.exit(code)


def help_if(argv: list[str], text: str) -> None:
    """Muestra la ayuda y sale si se pasa -h/--help."""
    if "-h" in argv or "--help" in argv:
        print(text.strip())
        sys.exit(0)


def entrypoint(fn):
    """Decorador para los main(): salida limpia con Ctrl+C o con `| head`."""
    import functools

    @functools.wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except KeyboardInterrupt:
            sys.exit(130)
        except BrokenPipeError:
            # Evita un segundo error al vaciar stdout en la salida del intérprete
            os.dup2(os.open(os.devnull, os.O_WRONLY), sys.stdout.fileno())
            sys.exit(0)

    return wrapper
