// npm run release -- <patch|minor|major|x.y.z>
// Bumps the npm and PyPI versions together, commits and creates the vX.Y.Z tag.
// Pushing the tag makes CI publish to both registries.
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
if (!version) { console.error('Usage: npm run release -- <patch|minor|major|x.y.z>'); process.exit(1); }
if (git('status', '--porcelain')) { console.error('✘ there are uncommitted changes'); process.exit(1); }

pkg.version = version;
writeFileSync(p('npm/package.json'), JSON.stringify(pkg, null, 2) + '\n');
const py = p('python/pyproject.toml');
writeFileSync(py, readFileSync(py, 'utf8').replace(/^version = ".+"/m, `version = "${version}"`));

git('add', 'npm/package.json', 'python/pyproject.toml');
git('commit', '-q', '-m', `chore(release): ${version}`);
// Annotated tag: `git push --follow-tags` only pushes annotated tags
git('tag', '-a', `v${version}`, '-m', `v${version}`);
console.log(`✔ v${version} is ready. Publish with: git push --follow-tags`);
