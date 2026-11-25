// How to run each implementation from the repo's source code.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PY = process.env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
const PY_MODULES = {
  devkit: 'devkit.manager',
  statusall: 'devkit.statusall',
  pullall: 'devkit.pullall',
  pushall: 'devkit.pushall',
  pruneall: 'devkit.pruneall',
  switchall: 'devkit.switchall',
  cleanall: 'devkit.cleanall',
};

const exec = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { env: { ...process.env, NO_COLOR: '1', ...env }, encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
};

const pyOk = spawnSync(PY, ['-c', 'import sys; sys.exit(sys.version_info < (3, 9))']).status === 0;

export const IMPLS = [
  {
    name: 'npm',
    skip: !existsSync(`${ROOT}npm/dist/pullall.js`) && 'not built yet: npm run build',
    run: (tool, args) => exec(process.execPath, [`${ROOT}npm/dist/${tool}.js`, ...args]),
  },
  {
    name: 'python',
    skip: !pyOk && `Python >= 3.9 not found (${PY}); set PYTHON=...`,
    run: (tool, args) =>
      exec(PY, ['-m', PY_MODULES[tool], ...args], { PYTHONPATH: `${ROOT}python/src`, PYTHONUTF8: '1' }),
  },
];
