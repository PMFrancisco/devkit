# devkit

Command-line tools for working with many git repos at once, for **Linux, macOS and Windows**,
published on **npm** (TypeScript) and **PyPI** (Python). No dependencies.

## Install

| With | Command | Requirements |
|---|---|---|
| npm | `npm install -g @pmfrancisco/devkit` | Node ≥ 20, git |
| uv | `uv tool install pmfrancisco-devkit` | git (uv downloads Python if needed) |
| pipx | `pipx install pmfrancisco-devkit` | Python ≥ 3.9, git |

Try without installing: `npx -p @pmfrancisco/devkit pullall` or `uvx --from pmfrancisco-devkit pullall`.

Update: `devkit update` (uses npm, uv, pipx or pip, depending on how it was installed).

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

All of them look for repos in `[folder]` (default: the current one) up to 2 levels deep,
process 8 repos in parallel (`-j N`), accept `-h`, and exit with code 1 if anything
failed. The ones that change something (`pushall`, `pruneall`, `switchall`, `cleanall`) accept `-n`/`--dry-run`.

They are meant to be used together; each one tells you which one comes next:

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

## Layout

```
npm/                 npm package (TypeScript → dist/)
  src/cli.ts         utilities: git(), colors, symbols, help…
  src/repos.ts       what the *all tools share: arguments, repo discovery, branch state, output
  src/tools.ts       registry: name → description
  src/<tool>.ts      one tool per file
python/              PyPI package
  src/devkit/cli.py      the same utilities
  src/devkit/repos.py    same as repos.ts
  src/devkit/tools.py    the same registry
  src/devkit/<tool>.py   one tool per file
tests/               black-box tests that run against BOTH implementations
  scenario.mjs       test repos covering every case (ahead, behind, diverged…)
scripts/             new.mjs (create a tool) and release.mjs (bump versions)
```

Every tool exists twice, once per ecosystem. The tests in `tests/` run the same
scenarios against both and check that they produce **exactly the same output**, and
that both packages declare the same commands and version.

## Development

Requirements: Node ≥ 20, Python ≥ 3.9, git.

```bash
npm ci --prefix npm          # installs TypeScript
npm test                     # builds and runs all the tests
npm run new -- my-tool "what it does"   # creates the tool in TS and Python and registers it
```

Use your local version as if it were installed:

```bash
cd npm && npm link           # npm commands pointing to your clone (npm run dev rebuilds on save)
uv tool install -e ./python  # or the Python ones, in editable mode
```

Rules to keep everything working on the 3 systems:

- Standard library only. No bash and no Unix commands (`grep`, `sed`, `rm`…).
- Run programs with `git()` from `cli.ts`/`cli.py` (no shell), never with command strings.
- Paths with `path.join` / `pathlib`, never by concatenating `/`.

## Publishing

```bash
npm run release -- patch     # bumps the version in both packages, commit + tag
git push --follow-tags       # CI runs the tests and publishes to npm and PyPI
```

One-time setup, using *trusted publishing* (no tokens):

- **PyPI**: on pypi.org → *Publishing* → *Add a pending publisher*: repo
  `PMFrancisco/devkit`, workflow `release.yml`, environment `pypi`.
  Also create the `pypi` environment on GitHub (*Settings → Environments*).
- **npm**: publish the first version by hand (`cd npm && npm publish`).
  Then, on npmjs.com → package → *Settings* → *Trusted publishing*:
  repo `PMFrancisco/devkit`, workflow `release.yml`.
