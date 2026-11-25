"""devkit: command-line tools for working with many git repos at once."""

from importlib.metadata import PackageNotFoundError, version

DIST_NAME = "pmfrancisco-devkit"

try:
    __version__ = version(DIST_NAME)
except PackageNotFoundError:  # running from source, not installed
    __version__ = "0.0.0+dev"
