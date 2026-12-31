#!/bin/sh
# herdr desktop app (~/.config/herdr-app) <- this folder. Idempotent.
# The app only watches its own folder, so edits here don't reload by themselves:
# re-run this after editing — swapping the links is what makes the app reload.
set -eu
SRC=$(cd "$(dirname "$0")" && pwd)
APP=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
mkdir -p "$APP/mods" "$APP/themes" "$HOME/.config"

TMP="$APP/.link-tmp" # mods 폴더 안에 두면 앱이 새 mod 로 알고 배치 파일에 적는다
link() { # $1 source, $2 destination: refuse to clobber a real file/folder
  if [ -e "$2" ] && [ ! -L "$2" ]; then echo "skip (real file there, move it first): $2"; return; fi
  ln -sfn "$1" "$TMP" && mv -fh "$TMP" "$2"
}

own() { # a file the app writes itself: a running app recreates it at once, so back it up and swap in one step
  if [ -f "$2" ] && [ ! -L "$2" ]; then b="$2.bak-$(date +%Y%m%d-%H%M%S)"; cp -p "$2" "$b"; echo "backed up: $b"
    ln -sfn "$1" "$TMP" && mv -fh "$TMP" "$2"
  else link "$1" "$2"; fi
}

for m in "$SRC"/mods/*/; do m=${m%/}; link "$m" "$APP/mods/$(basename "$m")"; done
for l in "$APP"/mods/*; do case "$(readlink "$l")" in "$SRC"/mods/*) [ -e "$l" ] || rm "$l";; esac; done # 여기서 지운 mod 의 끊긴 링크
link "$SRC/layouts" "$APP/layouts"
own "$SRC/keys.json" "$APP/keys.json"
own "$SRC/programs.json" "$APP/programs.json"
own "$SRC/settings.json" "$APP/settings.json"
for f in "$SRC"/themes/*.json; do link "$f" "$APP/themes/$(basename "$f")"; done
link "$(dirname "$SRC")/core" "$HOME/.config/herdr-core"
mkdir -p "$HOME/.local/bin" && link "$SRC/bin/herdr-open" "$HOME/.local/bin/herdr-open"
link "$(dirname "$SRC")/boss/herdr-boss" "$HOME/.local/bin/herdr-boss"
THINGS="$HOME/Documents/m1ucs/herdr-map/map/things" GLASS="$HOME/.local/bin/herdr-glass" # Architecture 모형의 물건 그림과 3D 창
if [ -d "$THINGS" ]; then
  link "$THINGS" "$APP/things" # 앱은 제 폴더 아래 그림만 읽는다
  if [ "$SRC/bin/herdr-glass.swift" -nt "$GLASS" ] && command -v swiftc >/dev/null; then # 소스가 바뀌었으면 다시 짓고, 떠 있던 옛 창은 내린다
    swiftc -O -o "$GLASS.new" "$SRC/bin/herdr-glass.swift" && mv -f "$GLASS.new" "$GLASS" && { pkill -x herdr-glass || :; }
  fi
fi
echo "linked: $(ls "$SRC/mods" | tr '\n' ' ')layouts themes keys.json programs.json settings.json herdr-core"
[ -s "$APP/machine-name" ] || echo "name this Mac in the sidebar: echo <work|personal> > $APP/machine-name"
