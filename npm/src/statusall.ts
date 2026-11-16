#!/usr/bin/env node
// statusall: estado de todos los repos: cambios y ramas por subir o bajar
import { git, sym, c } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, commits, goneWhy, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Uso: statusall [carpeta] [-j N] [--fetch]

Muestra, para cada repo git, la rama actual, los cambios sin commitear,
los stashes y qué ramas tienen commits por subir (pushall) o por bajar (pullall).
No cambia nada.
${COMMON_HELP}
  --fetch     hace fetch antes, para comparar con el estado real del remoto
              (sin él, compara con el último fetch)
`, { fetch: true });

await forEachRepo(o, async (dir, r) => {
  if (o.fetch) {
    const e = await fetchAll(dir);
    if (e !== null) r.err('falló el fetch', e);
  }

  const head = (await git(['symbolic-ref', '-q', '--short', 'HEAD'], dir)).stdout;
  const changes = (await git(['status', '--porcelain'], dir)).stdout.split('\n').filter(Boolean).length;
  const stashes = (await git(['stash', 'list'], dir)).stdout.split('\n').filter(Boolean).length;
  r.note = [
    head || 'HEAD separado',
    changes ? `${changes} ${changes === 1 ? 'cambio' : 'cambios'} sin commitear` : 'limpio',
    ...(stashes ? [`${stashes} ${stashes === 1 ? 'stash' : 'stashes'}`] : []),
  ].join(' · ');

  for (const b of await branches(dir)) {
    if (!b.upstream) r.line(c.dim(sym.none), b.name, 'sin upstream');
    else if (b.gone) r.skip(b.name, goneWhy(b));
    else if (b.ahead && b.behind) r.line(c.red(sym.both), b.name, `se ha separado: ${b.ahead} por subir y ${b.behind} por bajar`);
    else if (b.ahead) r.line(c.yellow(sym.up), b.name, `${commits(b.ahead)} por subir: pushall`);
    else if (b.behind) r.line(c.yellow(sym.down), b.name, `${commits(b.behind)} por bajar: pullall`);
    else r.ok(b.name);
  }
});
