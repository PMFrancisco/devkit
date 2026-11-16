# devkit (Python)

Mis herramientas de línea de comandos. Funcionan en Linux, macOS y Windows.
Solo necesitan Python ≥ 3.9 y git. Sin dependencias.

```bash
uv tool install <usuario>-devkit    # o: pipx install <usuario>-devkit
```

Probar sin instalar: `uvx --from <usuario>-devkit pullall`

| Comando | Qué hace |
|---|---|
| `pullall [carpeta] [-j N]` | fetch + fast-forward de todas las ramas de todos los repos |
| `devkit list\|update\|version` | gestiona la colección |

También disponible en npm: `npm install -g @<usuario>/devkit`.
Código y documentación: https://github.com/<usuario>/devkit
