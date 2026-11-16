// npm run release -- <patch|minor|major|x.y.z>
// Sube la versión en npm y PyPI a la vez, hace commit y crea el tag vX.Y.Z.
// Al hacer push del tag, la CI publica en los dos registros.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const p = (f) => fileURLToPath(new URL(`../${f}`, import.meta.url));
const git = (...a) => execFileSync('git', a, { cwd: p(''), encoding: 'utf8' }).trim();

const bump = process.argv[2];
const pkg = JSON.parse(readFileSync(p('npm/package.json'), 'utf8'));
const [M, m, pa] = pkg.version.split('.').map(Number);
const version = { major: `${M + 1}.0.0`, minor: `${M}.${m + 1}.0`, patch: `${M}.${m}.${pa + 1}` }[bump]
  ?? (/^\d+\.\d+\.\d+$/.test(bump ?? '') ? bump : null);
if (!version) { console.error('Uso: npm run release -- <patch|minor|major|x.y.z>'); process.exit(1); }
if (git('status', '--porcelain')) { console.error('✘ hay cambios sin commitear'); process.exit(1); }

pkg.version = version;
writeFileSync(p('npm/package.json'), JSON.stringify(pkg, null, 2) + '\n');
const py = p('python/pyproject.toml');
writeFileSync(py, readFileSync(py, 'utf8').replace(/^version = ".+"/m, `version = "${version}"`));

git('add', 'npm/package.json', 'python/pyproject.toml');
git('commit', '-q', '-m', `v${version}`);
git('tag', `v${version}`);
console.log(`✔ v${version} lista. Publica con: git push --follow-tags`);
