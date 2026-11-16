#!/usr/bin/env node
// pullall: fetch + fast-forward de todas las ramas de todos los repos
import { git } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, commits, goneWhy, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Uso: pullall [carpeta] [-j N]

Hace fetch y fast-forward de todas las ramas con upstream en cada repo git.
Nunca hace merges reales ni toca ramas que se han separado del remoto.
${COMMON_HELP}
`);

await forEachRepo(o, async (dir, r) => {
  const e = await fetchAll(dir);
  if (e !== null) return r.err('falló el fetch', e);

  for (const b of await branches(dir)) {
    if (!b.upstream) continue;
    if (b.gone) { r.skip(b.name, goneWhy(b)); continue; }
    if (b.ahead && b.behind) { r.err(b.name, 'se ha separado del remoto: haz rebase o merge a mano'); continue; }
    if (!b.behind) { r.ok(b.name, b.ahead ? `${commits(b.ahead)} por subir: pushall` : ''); continue; }

    const res = b.current
      ? await git(['merge', '--ff-only', '--quiet', b.upstream], dir)
      : await git(['fetch', '--quiet', '.', `${b.upstream}:${b.ref}`], dir);
    if (res.code === 0) r.ok(b.name, `+${commits(b.behind)}`);
    else r.err(b.name, b.current ? 'tiene cambios locales que lo impiden' : 'no se pudo actualizar');
  }
});
