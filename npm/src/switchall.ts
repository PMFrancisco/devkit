#!/usr/bin/env node
// switchall: cambia todos los repos a una rama (o a la de por defecto)
import { git } from './cli.js';
import { parseArgs, forEachRepo, branches, fetchAll, commits, COMMON_HELP } from './repos.js';

const o = parseArgs(process.argv.slice(2), `
Uso: switchall <rama> [carpeta] [-j N] [--fetch] [--dry-run]
     switchall --default [carpeta] [-j N] [--fetch] [--dry-run]

Cambia cada repo git a <rama>. Si la rama solo existe en el remoto, crea la
local siguiéndolo. Con --default, cambia a la rama por defecto de cada repo
(main, master...). Se salta los repos con cambios sin commitear: nunca se los
lleva de una rama a otra.
${COMMON_HELP}
  --default      la rama por defecto de cada repo, en vez de <rama>
  --fetch        hace fetch antes, para ver las ramas remotas nuevas
  -n, --dry-run  muestra qué cambiaría, sin cambiar nada
`, { dryRun: true, fetch: true, flags: ['--default'], args: (o) => (o.flags.has('--default') ? [] : ['rama']) });

const exists = async (dir: string, ref: string) => (await git(['show-ref', '--verify', '--quiet', ref], dir)).code === 0;

/** origin/HEAD si está configurado; si no, main o master. */
async function defaultBranch(dir: string): Promise<string | null> {
  const head = (await git(['symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD'], dir)).stdout;
  if (head) return head.replace(/^origin\//, '');
  for (const name of ['main', 'master']) {
    if ((await exists(dir, `refs/heads/${name}`)) || (await exists(dir, `refs/remotes/origin/${name}`))) return name;
  }
  return null;
}

await forEachRepo(o, async (dir, r) => {
  if (o.fetch) {
    const e = await fetchAll(dir);
    if (e !== null) return r.err('falló el fetch', e);
  }
  const target = o.args[0] ?? (await defaultBranch(dir));
  if (!target) return r.skip('rama por defecto', 'no se encuentra: ni origin/HEAD, ni main, ni master');

  const current = (await git(['symbolic-ref', '-q', '--short', 'HEAD'], dir)).stdout;
  if (current === target) return r.ok(target, 'ya estaba');
  const from = `desde ${current || 'HEAD separado'}`;

  const local = await exists(dir, `refs/heads/${target}`);
  const remotes = local ? [] : (await git(['for-each-ref', '--format=%(refname:short)', `refs/remotes/*/${target}`], dir))
    .stdout.split('\n').filter(Boolean);
  if (!local && !remotes.length) return r.skip(target, 'no existe en este repo');
  if (remotes.length > 1) return r.skip(target, `está en varios remotos (${remotes.join(', ')}): elige con git switch`);

  if ((await git(['status', '--porcelain', '--untracked-files=no'], dir)).stdout) {
    return r.skip(target, `hay cambios sin commitear en ${current || 'HEAD'}: haz commit o stash`);
  }

  const created = local ? '' : `; nueva, sigue a ${remotes[0]}`;
  if (o.dryRun) return r.todo(target, `cambiaría ${from}${created}`);

  const res = await git(local ? ['switch', '--quiet', target] : ['switch', '--quiet', '--track', remotes[0]!], dir);
  if (res.code !== 0) return r.err(target, `no se pudo cambiar: ${res.stderr.split('\n')[0] ?? ''}`);

  // Qué toca después con esta rama, con el mismo criterio que statusall
  const b = (await branches(dir)).find((x) => x.name === target);
  const next = !b ? ''
    : b.ahead && b.behind ? '; se ha separado del remoto'
    : b.behind ? `; ${commits(b.behind)} por bajar: pullall`
    : b.ahead ? `; ${commits(b.ahead)} por subir: pushall`
    : '';
  r.ok(target, `${from}${created}${next}`);
});
