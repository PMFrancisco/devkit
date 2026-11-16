#!/usr/bin/env node
// pruneall: borra las ramas cuyo remoto ya no existe, si es seguro
import { git } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Uso: pruneall [carpeta] [-j N] [--dry-run]

Hace fetch y borra las ramas locales cuya rama remota ya no existe (normalmente,
porque se mergeó el PR), en cada repo git. Solo borra una rama si todos sus
commits siguen en algún remoto, así que no se pierde trabajo. Las que tienen
commits que solo existen en local (por ejemplo, tras un squash merge) se avisan
pero no se tocan. Nunca borra la rama actual.
${COMMON_HELP}
  -n, --dry-run  muestra qué borraría, sin borrar nada
`, { dryRun: true });

await forEachRepo(o, async (dir, r) => {
  const e = await fetchAll(dir);
  if (e !== null) return r.err('falló el fetch', e);

  for (const b of await branches(dir)) {
    if (!b.gone) continue;
    if (b.current) { r.skip(b.name, 'es la rama actual: cambia de rama para borrarla'); continue; }

    if (!b.safe) { r.skip(b.name, `tiene commits que solo están en local; si sobra: git branch -D ${b.name}`); continue; }
    if (o.dryRun) { r.todo(b.name, 'se borraría'); continue; }

    const res = await git(['branch', '-D', '--quiet', b.name], dir);
    if (res.code === 0) r.ok(b.name, 'borrada');
    else r.err(b.name, `no se pudo borrar: ${res.stderr.split('\n')[0] ?? ''}`);
  }
});
