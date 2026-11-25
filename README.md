# devkit

Mis herramientas de línea de comandos, para **Linux, macOS y Windows**,
publicadas en **npm** (TypeScript) y en **PyPI** (Python). Sin dependencias.

## Instalar

| Con | Comando | Requisitos |
|---|---|---|
| npm | `npm install -g @pmfrancisco/devkit` | Node ≥ 20, git |
| uv | `uv tool install pmfrancisco-devkit` | git (uv descarga Python si hace falta) |
| pipx | `pipx install pmfrancisco-devkit` | Python ≥ 3.9, git |

Probar sin instalar: `npx -p @pmfrancisco/devkit pullall` o `uvx --from pmfrancisco-devkit pullall`.

Actualizar: `devkit update` (usa npm, uv, pipx o pip según cómo se instaló).

## Herramientas

| Comando | Qué hace |
|---|---|
| `statusall` | Estado de todos los repos: rama actual, cambios sin commitear, stashes y qué ramas tienen commits por subir o bajar. No cambia nada. `--fetch` para compararlo con el remoto real. |
| `pullall` | fetch + fast-forward de todas las ramas con upstream. Nunca hace merges. |
| `pushall` | push de las ramas con commits por subir. Nunca fuerza, no publica ramas nuevas ni recrea ramas borradas. |
| `pruneall` | Borra las ramas cuyo remoto ya no existe (PR mergeado), solo si todos sus commits siguen en el remoto. Nunca la rama actual. |
| `switchall <rama>` | Cambia todos los repos a una rama, creando la local si solo existe en el remoto. `--default` para ir a la rama por defecto de cada uno (main, master…). Se salta los repos con cambios sin commitear. |
| `cleanall` | Borra dependencias y cachés regenerables (`node_modules`, `.venv`, `__pycache__`, `target` de Rust…) para liberar disco. Solo las que git ignora y sin archivos versionados; nunca `.env` ni nada tuyo, y nunca sigue enlaces. `--build` incluye `dist/` y `build/`. |
| `devkit` | `list`, `update` y `version` de la colección. |

Todas buscan repos en `[carpeta]` (por defecto, la actual) hasta 2 niveles,
procesan 8 repos en paralelo (`-j N`), aceptan `-h` y salen con código 1 si algo
falló. Las que cambian algo (`pushall`, `pruneall`, `switchall`, `cleanall`) admiten `-n`/`--dry-run`.

Están pensadas para usarse juntas; cada una te dice cuál toca después:

```text
$ statusall --fetch
=== api === main · 2 cambios sin commitear
  ↓ main (3 commits por bajar: pullall)
  ↑ feature-x (1 commit por subir: pushall)
  - fix-login (la rama remota ya no existe: pruneall)

$ switchall --default  # todos a main/master
$ pullall             # baja lo nuevo
$ pushall             # sube lo tuyo
$ pruneall            # limpia las ramas de PRs ya mergeados
$ cleanall -n         # ¿cuánto disco ocupan las dependencias?
```

## Estructura

```
npm/                 paquete npm (TypeScript → dist/)
  src/cli.ts         utilidades: git(), colores, símbolos, ayuda…
  src/repos.ts       lo común de las *all: argumentos, buscar repos, estado de ramas, salida
  src/tools.ts       registro nombre → descripción
  src/<tool>.ts      una herramienta por archivo
python/              paquete PyPI
  src/devkit/cli.py      las mismas utilidades
  src/devkit/repos.py    lo mismo que repos.ts
  src/devkit/tools.py    el mismo registro
  src/devkit/<tool>.py   una herramienta por archivo
tests/               tests de caja negra que se ejecutan contra LAS DOS implementaciones
  scenario.mjs       repos de prueba con todos los casos (por subir, por bajar, separados…)
scripts/             new.mjs (crear herramienta) y release.mjs (versionar)
```

Cada herramienta existe dos veces, una por ecosistema. Los tests de `tests/`
ejecutan los mismos escenarios contra las dos y comprueban que dan **exactamente
la misma salida**, y que ambos paquetes declaran los mismos comandos y versión.

## Desarrollo

Requisitos: Node ≥ 20, Python ≥ 3.9, git.

```bash
npm ci --prefix npm          # instala TypeScript
npm test                     # compila y ejecuta todos los tests
npm run new -- mi-tool "qué hace"   # crea la herramienta en TS y Python y la registra
```

Usar tu versión local como si estuviera instalada:

```bash
cd npm && npm link           # comandos de npm apuntando a tu clon (npm run dev para recompilar al guardar)
uv tool install -e ./python  # o los de Python, en modo editable
```

Reglas para que todo funcione en los 3 sistemas:

- Solo biblioteca estándar. Nada de bash ni comandos de Unix (`grep`, `sed`, `rm`…).
- Ejecuta programas con `git()` de `cli.ts`/`cli.py` (sin shell), nunca con strings de comando.
- Rutas con `path.join` / `pathlib`, nunca concatenando `/`.

## Publicar

```bash
npm run release -- patch     # sube la versión en los dos paquetes, commit + tag
git push --follow-tags       # la CI pasa los tests y publica en npm y PyPI
```

Configuración inicial (una sola vez), con *trusted publishing*, sin tokens:

- **PyPI**: en pypi.org → *Publishing* → *Add a pending publisher*: repo
  `PMFrancisco/devkit`, workflow `release.yml`, environment `pypi`.
  Crea también el environment `pypi` en GitHub (*Settings → Environments*).
- **npm**: la primera versión se publica a mano (`cd npm && npm publish`).
  Después, en npmjs.com → paquete → *Settings* → *Trusted publishing*:
  repo `PMFrancisco/devkit`, workflow `release.yml`.
