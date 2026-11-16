#!/usr/bin/env node
// pushall: push de las ramas que van por delante del remoto
import { git } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, commits, goneWhy, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Uso: pushall [carpeta] [-j N] [--dry-run]

Hace fetch y luego push de cada rama con upstream que tenga commits por subir,
en cada repo git. Nunca fuerza: las ramas que se han separado del remoto se
quedan como están. No publica ramas sin upstream ni recrea ramas borradas.
${COMMON_HELP}
  -n, --dry-run  muestra qué subiría, sin subir nada
`, { dryRun: true });

await forEachRepo(o, async (dir, r) => {
  const e = await fetchAll(dir);
  if (e !== null) return r.err('falló el fetch', e);

  for (const b of await branches(dir)) {
    if (!b.upstream) continue;
    if (b.gone) { r.skip(b.name, goneWhy(b)); continue; }
    if (b.ahead && b.behind) { r.err(b.name, 'se ha separado del remoto: haz rebase o merge a mano'); continue; }
    if (!b.ahead) { r.ok(b.name, b.behind ? `${commits(b.behind)} por bajar: pullall` : ''); continue; }
    if (o.dryRun) { r.todo(b.name, `subiría ${commits(b.ahead)}`); continue; }

    const res = await git(['push', '--quiet', b.remote, `${b.ref}:${b.remoteRef}`], dir);
    if (res.code === 0) r.ok(b.name, `+${commits(b.ahead)}`);
    else r.err(b.name, `push rechazado: ${res.stderr.split('\n')[0] ?? ''}`);
  }
});
