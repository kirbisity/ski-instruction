#!/bin/sh
# Bundle src/ into site/stage.js. Needs three (npm) and esbuild; ESBUILD may point at a copy.
${ESBUILD:-npx esbuild} src/stage.js --bundle --minify --format=esm --target=es2022 --legal-comments=eof --outfile=site/stage.js
