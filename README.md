# devkit

Mis herramientas de línea de comandos. Funcionan en **Linux, macOS y Windows**
(cmd, PowerShell, Git Bash y WSL). Solo necesitan Node ≥ 18 y git.

## Instalar

```bash
npm install -g @<usuario>/devkit
```

Probar sin instalar: `npx -p @<usuario>/devkit pullall`

Actualizar: `devkit update` · Desinstalar: `npm uninstall -g @<usuario>/devkit`

## Herramientas

| Comando | Qué hace |
|---|---|
| `pullall [carpeta] [-j N]` | fetch + fast-forward de todas las ramas de todos los repos (en paralelo) |
| `devkit list\|update\|new\|version` | gestiona la colección |

Todas aceptan `-h`.

## Desarrollo

```bash
git clone https://github.com/<usuario>/devkit && cd devkit
npm link             # instala los comandos apuntando a tu clon: los cambios se ven al momento
devkit new mi-tool   # crea bin/mi-tool.js, lo registra en package.json y lo enlaza
npm test
```

Reglas para que todo siga funcionando en los 3 sistemas:

- Solo Node, sin dependencias. Nada de bash ni comandos de Unix (`grep`, `sed`, `rm`…).
- Ejecuta programas con `git()` / `npm()` de `lib/cli.js` (sin shell), nunca con strings de comando.
- Rutas con `path.join`, nunca concatenando `/`.
- La línea 2 de cada script es `// nombre: descripción` (la usa `devkit list`).

La CI (`.github/workflows/test.yml`) ejecuta los tests e instala el paquete en
Ubuntu, macOS y Windows con Node 18 y 22.

## Publicar una versión

```bash
npm version patch    # sube la versión y crea el tag de git
npm publish
git push --follow-tags
```
