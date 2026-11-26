"""devkit: manages this collection of tools"""

from __future__ import annotations

import importlib
import subprocess
import sys

from . import DIST_NAME, __version__
from .cli import bold, entrypoint, fail
from .tools import TOOLS

USAGE = """Usage: devkit <command>

  list          List the available tools
  help [tool]   Show the help of a tool
  update        Update devkit to the latest version
  version       Show the installed version

Tools:"""


def usage() -> None:
    print(USAGE)
    cmd_list([])


def distance(a: str, b: str) -> int:
    """Levenshtein edit distance, used to suggest the command the user probably meant."""
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        row = [i]
        for j, cb in enumerate(b, 1):
            row.append(min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = row
    return prev[-1]


def unknown(cmd: str) -> None:
    if cmd != "devkit" and cmd in TOOLS:
        fail(f"{cmd} is not a devkit command: it is a tool, run it directly (try: {cmd} -h)")
    # On a tie the first command wins, so the order of COMMANDS matters
    best = min(COMMANDS, key=lambda name: distance(cmd, name))
    if distance(cmd, best) <= 2:
        fail(f"unknown command: {cmd}. Did you mean {best}?")
    fail(f"unknown command: {cmd} (run devkit to see the available commands)")


def cmd_list(_args: list[str]) -> None:
    for name, desc in TOOLS.items():
        print(f"  {bold(name.ljust(12))} {desc}")


def cmd_help(args: list[str]) -> None:
    tool = args[0] if args else ""
    if tool in ("", "devkit"):
        return usage()
    if tool not in TOOLS:
        fail(f"unknown tool: {tool} (run devkit list to see the available tools)")
    # Each tool is its own module: ask it for its own help, exactly as `<tool> -h` would
    importlib.import_module(f".{tool}", __package__).main(["-h"])


def cmd_update(_args: list[str]) -> None:
    # Detect how it was installed, to upgrade with the same tool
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
        fail(f"could not run {cmd[0]}: {e}")


def cmd_version(_args: list[str]) -> None:
    print(f"{DIST_NAME} {__version__}")


COMMANDS = {"list": cmd_list, "help": cmd_help, "update": cmd_update, "version": cmd_version}


@entrypoint
def main(argv: list[str] | None = None) -> None:
    argv = list(sys.argv[1:] if argv is None else argv)
    cmd, rest = (argv[0], argv[1:]) if argv else ("", [])
    if cmd in ("-v", "--version"):
        cmd_version(rest)
    elif cmd in ("", "-h", "--help"):
        usage()
    elif cmd in COMMANDS:
        COMMANDS[cmd](rest)
    else:
        unknown(cmd)


if __name__ == "__main__":
    main()
