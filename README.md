# devkit

Mis herramientas de línea de comandos, para **Linux, macOS y Windows**,
publicadas en **npm** (TypeScript) y en **PyPI** (Python). Sin dependencias.

## Instalar

| Con | Comando | Requisitos |
|---|---|---|
| npm | `npm install -g @<usuario>/devkit` | Node ≥ 20, git |
| uv | `uv tool install <usuario>-devkit` | git (uv descarga Python si hace falta) |
| pipx | `pipx install <usuario>-devkit` | Python ≥ 3.9, git |

Probar sin instalar: `npx -p @<usuario>/devkit pullall` o `uvx --from <usuario>-devkit pullall`.

Actualizar: `devkit update` (usa npm, uv, pipx o pip según cómo se instaló).

## Herramientas

| Comando | Qué hace |
|---|---|
| `pullall [carpeta] [-j N]` | fetch + fast-forward de todas las ramas de todos los repos (en paralelo) |
| `devkit list\|update\|version` | gestiona la colección |

Todas aceptan `-h`.

## Estructura

```
npm/                 paquete npm (TypeScript → dist/)
  src/cli.ts         utilidades comunes: git(), colores, ayuda…
  src/tools.ts       registro nombre → descripción
  src/<tool>.ts      una herramienta por archivo
python/              paquete PyPI
  src/devkit/cli.py      las mismas utilidades
  src/devkit/tools.py    el mismo registro
  src/devkit/<tool>.py   una herramienta por archivo
tests/               tests de caja negra que se ejecutan contra LAS DOS implementaciones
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
  `<usuario>/devkit`, workflow `release.yml`, environment `pypi`.
  Crea también el environment `pypi` en GitHub (*Settings → Environments*).
- **npm**: la primera versión se publica a mano (`cd npm && npm publish`).
  Después, en npmjs.com → paquete → *Settings* → *Trusted publishing*:
  repo `<usuario>/devkit`, workflow `release.yml`.
