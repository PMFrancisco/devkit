// npm run new -- <name> "<description>"
// Creates the tool in TS and Python and registers it everywhere it needs to be.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [name, desc = 'describe what it does here'] = process.argv.slice(2);
if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error('Usage: npm run new -- <name> "<description>"   (lowercase letters, digits and -)');
  process.exit(1);
}
const p = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
const edit = (f, fn) => writeFileSync(p(f), fn(readFileSync(p(f), 'utf8')));
const mod = name.replaceAll('-', '_'); // valid Python module name
const key = /^[a-z]\w*$/.test(name) ? name : `'${name}'`; // JS object key
const ts = `npm/src/${name}.ts`, py = `python/src/devkit/${mod}.py`;
if (existsSync(p(ts)) || existsSync(p(py))) { console.error(`✘ ${name} already exists`); process.exit(1); }

writeFileSync(p(ts), `#!/usr/bin/env node
// ${name}: ${desc}
import { helpIf, sym, c } from './cli.js';

const argv = process.argv.slice(2);
helpIf(argv, \`
Usage: ${name} [args]

${desc}
\`);

console.log(\`\${c.green(sym.ok)} Hello from ${name}\`);
`);

writeFileSync(p(py), `"""${name}: ${desc}"""

from __future__ import annotations

import sys

from .cli import OK, entrypoint, green, help_if

HELP = """
Usage: ${name} [args]

${desc}
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    argv = list(sys.argv[1:] if argv is None else argv)
    help_if(argv, HELP)
    print(f"{green(OK)} Hello from ${name}")


if __name__ == "__main__":
    main()
`);

edit('npm/package.json', (s) => {
  const j = JSON.parse(s);
  j.bin = Object.fromEntries(Object.entries({ ...j.bin, [name]: `dist/${name}.js` }).sort());
  return JSON.stringify(j, null, 2) + '\n';
});
edit('python/pyproject.toml', (s) => s.replace(/(\[project\.scripts\]\n(?:.+\n)*)/, `$1${name} = "devkit.${mod}:main"\n`));
edit('npm/src/tools.ts', (s) => s.replace(/\n};/, `\n  ${key}: '${desc}',\n};`));
edit('python/src/devkit/tools.py', (s) => s.replace(/\n}/, `\n    "${name}": "${desc}",\n}`));
edit('tests/impls.mjs', (s) => s.replace(/\n};/, `\n  ${key}: 'devkit.${mod}',\n};`));

console.log(`✔ created ${ts} and ${py}
  Registered in package.json, pyproject.toml, tools.ts, tools.py and tests/impls.mjs.
  Implement the logic in both, add tests in tests/ and run: npm test`);
