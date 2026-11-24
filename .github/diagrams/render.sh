#!/usr/bin/env bash
# Renders every diagram here to light and dark PNGs at 2x for the docs (public/docs/diagrams).
#   .github/diagrams/render.sh [name ...]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out="$here/../../public/docs/diagrams"
mkdir -p "$out"
chrome="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
pcfg=$(mktemp -t puppeteer.XXXX).json
printf '{"executablePath": "%s"}\n' "$chrome" > "$pcfg"
names=("$@"); [ ${#names[@]} -eq 0 ] && names=($(cd "$here" && ls *.mmd | sed 's/\.mmd$//'))
for n in "${names[@]}"; do
  mmdc -i "$here/$n.mmd" -o "$out/$n-light.png" -c "$here/mermaid-light.json" -C "$here/fonts.css" -b '#f2efe9' -s 2 -p "$pcfg" -q
  mmdc -i "$here/$n.mmd" -o "$out/$n-dark.png" -c "$here/mermaid-dark.json" -C "$here/fonts.css" -b '#141413' -s 2 -p "$pcfg" -q
  echo "$n: $(magick identify -format '%wx%h' "$out/$n-light.png")"
done
rm -f "$pcfg"
