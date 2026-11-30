# devkit

Command-line tools for working with many git repos at once: see how they all
stand, pull, push, clean up merged branches, switch branches and free disk
space, in every repo of a folder with a single command.

Works on **Linux, macOS and Windows**. Available on **npm** and **PyPI**, with no
dependencies.

## Install

| With | Command | Requirements |
|---|---|---|
| npm | `npm install -g @pmfrancisco/devkit` | Node ≥ 20, git |
| uv | `uv tool install pmfrancisco-devkit` | git (uv downloads Python if needed) |
| pipx | `pipx install pmfrancisco-devkit` | Python ≥ 3.9, git |

Try it without installing: `npx -p @pmfrancisco/devkit statusall` or
`uvx --from pmfrancisco-devkit statusall`.

## Quick start

Go to the folder where you keep your repos and run:

```bash
statusall --fetch   # how every repo and branch stands
pullall             # bring every branch up to date
```

Every tool looks for git repos in the current folder (or the one you pass) and
up to 2 levels below it, so `~/code/api` and `~/code/clients/web` are both found.

## Tools

| Command | What it does |
|---|---|
| `statusall` | Status of every repo: current branch, uncommitted changes, stashes, and which branches have commits to push or pull. Changes nothing. Use `--fetch` to compare against the real remote. |
| `pullall` | fetch + fast-forward of every branch with an upstream. Never makes merges. |
| `pushall` | Pushes branches that have commits to push. Never forces, never publishes new branches or recreates deleted ones. |
| `pruneall` | Deletes branches whose remote is gone (merged PR), only if all their commits are still on the remote. Never the current branch. |
| `switchall <branch>` | Switches every repo to a branch, creating the local one if it only exists on the remote. `--default` goes to each repo's default branch (main, master…). Skips repos with uncommitted changes. |
| `cleanall` | Deletes regenerable dependencies and caches (`node_modules`, `.venv`, `__pycache__`, Rust `target`…) to free disk space. Only those git ignores and that have no tracked files; never `.env` or anything of yours, and it never follows links. `--build` also includes `dist/` and `build/`. |
| `devkit` | `list`, `help [tool]`, `update` and `version` for the collection. |

### Common options

- `[folder]`: where to look for repos (default: the current folder)
- `-j N`: how many repos to process in parallel (default: 8)
- `-h`: help of the tool
- `-n`, `--dry-run`: show what would change, without changing anything
  (`pushall`, `pruneall`, `switchall` and `cleanall`)

They exit with code 1 if anything failed, so they also work in scripts.

## Typical workflow

The tools are meant to be used together, and each one tells you which one comes next:

```text
$ statusall --fetch
=== api === main · 2 uncommitted changes
  ↓ main (3 commits to pull: pullall)
  ↑ feature-x (1 commit to push: pushall)
  - fix-login (remote branch no longer exists: pruneall)

$ switchall --default   # everything to main/master
$ pullall               # pull what is new
$ pushall               # push what is yours
$ pruneall              # clean up branches of merged PRs
$ cleanall -n           # how much disk do the dependencies take?
```

## Help

```bash
devkit                # list every tool
devkit help pullall   # help of one tool (same as pullall -h)
```

## Update and uninstall

`devkit update` updates devkit with whatever you installed it with (npm, uv,
pipx or pip). To uninstall:

| Installed with | Command |
|---|---|
| npm | `npm uninstall -g @pmfrancisco/devkit` |
| uv | `uv tool uninstall pmfrancisco-devkit` |
| pipx | `pipx uninstall pmfrancisco-devkit` |

## License

[MIT](LICENSE)
