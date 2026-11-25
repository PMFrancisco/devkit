# devkit (Python)

Mis herramientas de línea de comandos. Funcionan en Linux, macOS y Windows.
Solo necesitan Python ≥ 3.9 y git. Sin dependencias.

```bash
uv tool install pmfrancisco-devkit    # o: pipx install pmfrancisco-devkit
```

Probar sin instalar: `uvx --from pmfrancisco-devkit pullall`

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

También disponible en npm: `npm install -g @pmfrancisco/devkit`.
Código y documentación: https://github.com/PMFrancisco/devkit
