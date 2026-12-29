#!/bin/bash
# Double-click to start Talk CAD on this Mac.
cd "$(dirname "$0")" || exit 1
stop() { echo; echo "$1"; echo "Press Return to close."; read -r; exit 1; }
command -v node >/dev/null || stop "Talk CAD needs Node.js. Install it from https://nodejs.org, then open this again."
[ "$(node -p 'parseInt(process.versions.node)')" -ge 22 ] || stop "Talk CAD needs Node.js 22 or newer; this is $(node -v). Update it from https://nodejs.org."
if [ ! -f vendor/opencascade.wasm ]; then
  echo "First run: getting the CAD engine. This takes a minute."
  PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --no-fund --no-audit && npm run --silent vendor || stop "That did not finish. Check the internet connection and open this again."
fi
node scripts/serve.mjs --open || stop "Talk CAD stopped."
