#!/usr/bin/env sh
# Production build: copies the site to dist/ with minified CSS and JS.
# Needs Node 18+ (esbuild runs through npx; nothing is installed into the project).
set -eu
cd "$(dirname "$0")"
rm -rf dist && mkdir dist
cp index.html dist/
cp -R assets dist/
npx -y esbuild@0.25 styles.css --minify --outfile=dist/styles.css --log-level=warning
npx -y esbuild@0.25 main.js --minify --outfile=dist/main.js --log-level=warning
# warroom.js imports "three" through the page's import map, so keep those imports external.
npx -y esbuild@0.25 warroom.js --minify --format=esm --outfile=dist/warroom.js --log-level=warning
echo "Built dist/ ($(du -sh dist | cut -f1))"
