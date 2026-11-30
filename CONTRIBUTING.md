# Contributing

Notes for working on devkit itself. To use it, see the [README](README.md).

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
