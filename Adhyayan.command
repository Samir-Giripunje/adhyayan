#!/bin/bash
# Double-click to start Adhyayan on this Mac: it runs `npm start` and opens the app in your browser.
# Port 5432 keeps the same browser address as before (http://127.0.0.1:5432), so the browser's copy of your
# progress is found. Close this window (or press Ctrl+C) to stop. The desktop app (npm run dist, see README) is the
# installable version; this stays for running from the source folder in a browser, and for opening the browser
# version once to save a copy of its progress for the desktop app.
cd "$(dirname "$0")" || exit 1
if ! command -v npm >/dev/null 2>&1; then
  echo "Adhyayan needs Node.js. Install it from https://nodejs.org, then double-click this file again."
  read -r -p "Press Return to close." _
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "First run: installing what Adhyayan needs (once)…"
  npm install || { read -r -p "Install failed. Press Return to close." _; exit 1; }
fi
npm start -- --port "${ADHY_PORT:-5432}"
status=$?
if [ $status -ne 0 ]; then read -r -p "Adhyayan stopped (exit $status). Press Return to close." _; fi
exit $status
