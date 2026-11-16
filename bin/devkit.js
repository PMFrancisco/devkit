#!/usr/bin/env node
// devkit: gestiona esta colección de herramientas
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { npm, git, sym, c, fail } from '../lib/cli.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PKG_PATH = join(ROOT, 'package.json');
const pkg = JSON.parse(readFileSync(PKG_PATH, 'utf8'));
const isClone = existsSync(join(ROOT, '.git')); // desarrollo (npm link) vs. instalado de npm

const [cmd, ...args] = process.argv.slice(2);

const description = (file) => {
  const line = readFileSync(join(ROOT, file), 'utf8').split('\n')[1] ?? '';
  return line.replace(/^\/\/\s*/, '').replace(/^[\w-]+:\s*/, '');
};

const commands = {
  list() {
    for (const [name, file] of Object.entries(pkg.bin))
      console.log(`  ${c.bold(name.padEnd(12))} ${description(file)}`);
  },

  version() { console.log(`${pkg.name} ${pkg.version}`); },

  async update() {
    if (isClone) {
      const r = await git(['pull', '--ff-only', '--quiet'], ROOT);
      if (r.code !== 0) fail(r.stderr || 'git pull falló');
      process.exit(npm(['link', '--silent'], { cwd: ROOT })); // reenlaza comandos nuevos
    }
    process.exit(npm(['install', '-g', `${pkg.name}@latest`]));
  },

  new() {
    const name = args[0];
    if (!name || !/^[a-z][\w-]*$/.test(name)) fail('Uso: devkit new <nombre> (minúsculas, números, - y _)');
    if (!isClone) fail("'new' solo funciona en un clon del repo, no en la instalación de npm");
    if (pkg.bin[name]) fail(`ya existe el comando ${name}`);
    const file = `bin/${name}.js`;
    writeFileSync(join(ROOT, file), TEMPLATE(name));
    pkg.bin = Object.fromEntries(Object.entries({ ...pkg.bin, [name]: file }).sort());
    writeFileSync(PKG_PATH, JSON.stringify(pkg, null, 2) + '\n');
    npm(['link', '--silent'], { cwd: ROOT });
    console.log(`${c.green(sym.ok)} creado ${file} (ya disponible como '${name}')`);
  },
};

const TEMPLATE = (name) => `#!/usr/bin/env node
// ${name}: describe aquí lo que hace
import { helpIf, git, sym, c, fail } from '../lib/cli.js';

const argv = process.argv.slice(2);
helpIf(argv, \`
Uso: ${name} [args]
\`);

console.log(\`\${c.green(sym.ok)} Hola desde ${name}\`);
`;

if (cmd === '-v' || cmd === '--version') commands.version();
else if (commands[cmd]) await commands[cmd]();
else {
  console.log(`Uso: devkit <comando>

  list            Lista las herramientas disponibles
  update          Actualiza devkit a la última versión
  new <nombre>    Crea una herramienta nueva (en un clon del repo)
  version         Muestra la versión instalada

Herramientas:`);
  commands.list();
}
