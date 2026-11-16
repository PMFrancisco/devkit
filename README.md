# devkit

Mis herramientas de línea de comandos.

## Instalar

```bash
curl -fsSL https://raw.githubusercontent.com/<usuario>/devkit/main/install.sh | bash
```

o desde un clon: `./install.sh`. Enlaza cada script de `bin/` en `~/.local/bin`.

## Herramientas

| Comando | Qué hace |
|---|---|
| `pullall [carpeta]` | fetch + fast-forward de todas las ramas de todos los repos |
| `devkit list\|update\|new\|uninstall` | gestiona la colección |

## Añadir una herramienta

```bash
devkit new mi-tool   # crea bin/mi-tool desde la plantilla y la enlaza
```

Convención: la línea 2 de cada script es `# nombre: descripción` (la usa `devkit list`),
y todo script acepta `-h`.
