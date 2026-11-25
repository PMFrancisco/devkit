// Checks that npm and Python declare exactly the same tools and version.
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

test('same commands in package.json, pyproject.toml and both TOOLS registries', () => {
  const expected = sorted(pkg.bin);
  assert.deepEqual(sorted(pyScripts), expected, 'pyproject [project.scripts]');
  assert.deepEqual(sorted(tsTools), expected, 'npm/src/tools.ts');
  assert.deepEqual(sorted(pyTools), expected, 'python/src/devkit/tools.py');
});

test('same descriptions in TS and Python', () => assert.deepEqual(pyTools, tsTools));

test('every npm bin points to an existing source file', () => {
  for (const [name, file] of Object.entries(pkg.bin)) {
    assert.equal(file, `dist/${name}.js`);
    read(`npm/src/${name}.ts`);
  }
});

test('same version on npm and PyPI', () => {
  assert.equal(pyproject.match(/^version = "(.+)"/m)[1], pkg.version);
});

test('Python DIST_NAME matches the name in pyproject.toml', () => {
  const dist = read('python/src/devkit/__init__.py').match(/^DIST_NAME = "(.+)"/m)[1];
  assert.equal(dist, pyproject.match(/^name = "(.+)"/m)[1]);
});
