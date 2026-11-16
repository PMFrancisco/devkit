// npm run new -- <nombre> "<descripción>"
// Crea la herramienta en TS y Python y la registra en todos los sitios.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const [name, desc = 'describe aquí lo que hace'] = process.argv.slice(2);
if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) {
  console.error('Uso: npm run new -- <nombre> "<descripción>"   (minúsculas, números y -)');
  process.exit(1);
}
const p = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
const edit = (f, fn) => writeFileSync(p(f), fn(readFileSync(p(f), 'utf8')));
const mod = name.replaceAll('-', '_'); // nombre de módulo Python válido
const key = /^[a-z]\w*$/.test(name) ? name : `'${name}'`; // clave de objeto JS
const ts = `npm/src/${name}.ts`, py = `python/src/devkit/${mod}.py`;
if (existsSync(p(ts)) || existsSync(p(py))) { console.error(`✘ ya existe ${name}`); process.exit(1); }

writeFileSync(p(ts), `#!/usr/bin/env node
// ${name}: ${desc}
import { helpIf, sym, c } from './cli.js';

const argv = process.argv.slice(2);
helpIf(argv, \`
Uso: ${name} [args]

${desc}
\`);

console.log(\`\${c.green(sym.ok)} Hola desde ${name}\`);
`);

writeFileSync(p(py), `"""${name}: ${desc}"""

from __future__ import annotations

import sys

from .cli import OK, entrypoint, green, help_if

HELP = """
Uso: ${name} [args]

${desc}
"""


@entrypoint
def main(argv: list[str] | None = None) -> None:
    argv = list(sys.argv[1:] if argv is None else argv)
    help_if(argv, HELP)
    print(f"{green(OK)} Hola desde ${name}")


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

console.log(`✔ creados ${ts} y ${py}
  Registrado en package.json, pyproject.toml, tools.ts, tools.py y tests/impls.mjs.
  Implementa la lógica en los dos, añade tests en tests/ y ejecuta: npm test`);
