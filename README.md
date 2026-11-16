# devkit

Mis herramientas de línea de comandos.

## Instalar

Con npm:

```bash
npm install -g @<usuario>/devkit
```

Sin npm (solo git + bash):

```bash
curl -fsSL https://raw.githubusercontent.com/<usuario>/devkit/main/install.sh | bash
```

o desde un clon: `./install.sh`. Enlaza cada script de `bin/` en `~/.local/bin`.

`devkit update` funciona en ambos casos (usa `npm` o `git pull` según cómo se instaló).
Requiere bash: Linux, macOS o WSL en Windows.

## Herramientas

| Comando | Qué hace |
|---|---|
| `pullall [carpeta]` | fetch + fast-forward de todas las ramas de todos los repos |
| `devkit list\|update\|new\|uninstall` | gestiona la colección |

## Añadir una herramienta

```bash
devkit new mi-tool   # crea bin/mi-tool, lo añade a "bin" en package.json y lo enlaza
```

## Publicar una versión en npm

```bash
npm version patch    # sube la versión y crea el tag de git
npm publish
git push --follow-tags
```

Convención: la línea 2 de cada script es `# nombre: descripción` (la usa `devkit list`),
y todo script acepta `-h`.
