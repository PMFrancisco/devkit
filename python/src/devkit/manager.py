"""devkit: gestiona esta colección de herramientas"""

from __future__ import annotations

import subprocess
import sys

from . import DIST_NAME, __version__
from .cli import bold, entrypoint, fail
from .tools import TOOLS

USAGE = """Uso: devkit <comando>

  list       Lista las herramientas disponibles
  update     Actualiza devkit a la última versión
  version    Muestra la versión instalada

Herramientas:"""


def cmd_list() -> None:
    for name, desc in TOOLS.items():
        print(f"  {bold(name.ljust(12))} {desc}")


def cmd_update() -> None:
    # Detecta cómo se instaló para actualizar con la misma herramienta
    prefix = sys.prefix.replace("\\", "/")
    if "/uv/tools/" in prefix:
        cmd = ["uv", "tool", "upgrade", DIST_NAME]
    elif "/pipx/venvs/" in prefix:
        cmd = ["pipx", "upgrade", DIST_NAME]
    else:
        cmd = [sys.executable, "-m", "pip", "install", "--upgrade", DIST_NAME]
    try:
        sys.exit(subprocess.call(cmd))
    except OSError as e:
        fail(f"no se pudo ejecutar {cmd[0]}: {e}")


@entrypoint
def main(argv: list[str] | None = None) -> None:
    argv = list(sys.argv[1:] if argv is None else argv)
    cmd = argv[0] if argv else ""
    if cmd in ("version", "-v", "--version"):
        print(f"{DIST_NAME} {__version__}")
    elif cmd == "list":
        cmd_list()
    elif cmd == "update":
        cmd_update()
    else:
        print(USAGE)
        cmd_list()


if __name__ == "__main__":
    main()
