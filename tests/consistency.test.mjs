// Comprueba que npm y Python declaran exactamente las mismas herramientas y versión.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = (p) => readFileSync(fileURLToPath(new URL(`../${p}`, import.meta.url)), 'utf8');
const pkg = JSON.parse(read('npm/package.json'));
const pyproject = read('python/pyproject.toml');

const pyScripts = Object.fromEntries(
  [...pyproject.split('[project.scripts]')[1].split('\n[')[0].matchAll(/^([\w-]+)\s*=\s*"([^"]+)"/gm)]
    .map((m) => [m[1], m[2]]),
);
const tsTools = Object.fromEntries([...read('npm/src/tools.ts').matchAll(/^\s+'?([\w-]+)'?: '([^']+)'/gm)].map((m) => [m[1], m[2]]));
const pyTools = Object.fromEntries([...read('python/src/devkit/tools.py').matchAll(/^\s+"([\w-]+)": "([^"]+)"/gm)].map((m) => [m[1], m[2]]));

const sorted = (o) => Object.keys(o).sort();

test('mismos comandos en package.json, pyproject.toml y los registros TOOLS', () => {
  const expected = sorted(pkg.bin);
  assert.deepEqual(sorted(pyScripts), expected, 'pyproject [project.scripts]');
  assert.deepEqual(sorted(tsTools), expected, 'npm/src/tools.ts');
  assert.deepEqual(sorted(pyTools), expected, 'python/src/devkit/tools.py');
});

test('mismas descripciones en TS y Python', () => assert.deepEqual(pyTools, tsTools));

test('cada bin de npm apunta a un fuente existente', () => {
  for (const [name, file] of Object.entries(pkg.bin)) {
    assert.equal(file, `dist/${name}.js`);
    read(`npm/src/${name}.ts`);
  }
});

test('misma versión en npm y PyPI', () => {
  assert.equal(pyproject.match(/^version = "(.+)"/m)[1], pkg.version);
});

test('DIST_NAME de Python coincide con el nombre en pyproject.toml', () => {
  const dist = read('python/src/devkit/__init__.py').match(/^DIST_NAME = "(.+)"/m)[1];
  assert.equal(dist, pyproject.match(/^name = "(.+)"/m)[1]);
});
