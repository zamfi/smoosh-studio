#!/bin/sh
# Redraws the app icon and link-preview picture in icons/ from tools/cover.html.
# Needs Google Chrome. Run from anywhere:  sh tools/make-covers.sh
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
mkdir -p "$ROOT/icons"
shot() { # mode width height file
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 \
    --default-background-color=00000000 --virtual-time-budget=3000 \
    --window-size="$2,$3" --screenshot="$ROOT/icons/$4" \
    "file://$ROOT/tools/cover.html?mode=$1&w=$2&h=$3" >/dev/null 2>&1
  echo "icons/$4"
}
shot icon 512 512 icon-512.png
shot icon 192 192 icon-192.png
shot icon 180 180 apple-touch-icon.png
shot round 64 64 favicon.png
shot cover 1200 630 cover.png
