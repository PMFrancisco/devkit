# devkit (npm)

Mis herramientas de línea de comandos. Funcionan en Linux, macOS y Windows.
Solo necesitan Node ≥ 20 y git. Sin dependencias.

```bash
npm install -g @<usuario>/devkit
```

Probar sin instalar: `npx -p @<usuario>/devkit pullall`

| Comando | Qué hace |
|---|---|
| `pullall [carpeta] [-j N]` | fetch + fast-forward de todas las ramas de todos los repos |
| `devkit list\|update\|version` | gestiona la colección |

También disponible en PyPI: `uv tool install <usuario>-devkit`.
Código y documentación: https://github.com/<usuario>/devkit
