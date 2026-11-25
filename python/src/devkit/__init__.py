"""devkit: mis herramientas de línea de comandos."""

from importlib.metadata import PackageNotFoundError, version

DIST_NAME = "pmfrancisco-devkit"

try:
    __version__ = version(DIST_NAME)
except PackageNotFoundError:  # ejecutando desde el código fuente sin instalar
    __version__ = "0.0.0+dev"
