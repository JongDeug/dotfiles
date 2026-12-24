#!/bin/sh
# Adds my other machines to herdr-core. Names are Hosts in ~/.ssh/config. Safe to re-run.
set -eu
PATH="$HOME/.local/bin:$PATH"
me=$(cat "${HERDR_APP_HOME:-$HOME/.config/herdr-app}/machine-name" 2>/dev/null || true)
[ -n "$me" ] || { echo "first: echo <work|personal> > ~/.config/herdr-app/machine-name" >&2; exit 1; }
have=$(herdr-core machine ls)
for m in vision personal work; do
  [ "$m" = "$me" ] && continue
  case $have in *"\"name\":\"$m\""*) echo "already there: $m"; continue ;; esac
  herdr-core machine add "$m" || echo "failed: $m (does 'ssh $m' work?)" >&2
done
