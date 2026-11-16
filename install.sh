#!/usr/bin/env bash
# Instalador de devkit.
#   Desde un clon:   ./install.sh
#   En remoto:       curl -fsSL https://raw.githubusercontent.com/<usuario>/devkit/main/install.sh | bash
set -eu

REPO="${DEVKIT_REPO:-https://github.com/<usuario>/devkit.git}"
DEST="${DEVKIT_DIR:-$HOME/.local/share/devkit}"
BIN_DIR="${DEVKIT_BIN:-$HOME/.local/bin}"

# Si se ejecuta desde dentro de un clon, usar ese; si no, clonar/actualizar
src="${BASH_SOURCE[0]:-}"
if [ -n "$src" ] && [ -f "$(dirname "$src")/bin/devkit" ]; then
  DEST="$(cd "$(dirname "$src")" && pwd)"
elif [ -d "$DEST/.git" ]; then
  git -C "$DEST" pull --ff-only --quiet
else
  git clone --quiet "$REPO" "$DEST"
fi

DEVKIT_BIN="$BIN_DIR" "$DEST/bin/devkit" link

# Asegurar que BIN_DIR está en el PATH
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    for rc in ~/.bashrc ~/.zshrc; do
      [ -f "$rc" ] || continue
      grep -qs 'devkit: PATH' "$rc" || \
        printf '\nexport PATH="%s:$PATH"  # devkit: PATH\n' "$BIN_DIR" >> "$rc"
    done
    echo "ℹ Añadido $BIN_DIR al PATH. Abre una terminal nueva o: source ~/.bashrc" ;;
esac

echo "✔ devkit instalado desde $DEST"
"$DEST/bin/devkit" list
