#!/bin/sh
# Builds the zip for the Chrome Web Store: the extension without the "key" line, which the store sets itself.
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
cp -R extension/. "$tmp/"
node -e 'const fs=require("fs"),f=process.argv[1],m=JSON.parse(fs.readFileSync(f));delete m.key;fs.writeFileSync(f,JSON.stringify(m,null,2)+"\n");process.stdout.write(m.version)' "$tmp/manifest.json" > "$tmp.version"
out="$PWD/store/satchelink-$(cat "$tmp.version")-store.zip"
rm -f "$out"
(cd "$tmp" && zip -q -r -X "$out" . -x '*.DS_Store')
rm -rf "$tmp" "$tmp.version"
echo "$out"
