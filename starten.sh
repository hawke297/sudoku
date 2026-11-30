#!/usr/bin/env bash
# Startet die Sudoku 3 Web-App lokal im Browser (erforderlich für ES6-Module & PWA-Offline-Modus)
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${1:-8080}"
echo "Sudoku 3 Web-App läuft unter: http://127.0.0.1:${PORT}/"
echo "Beenden mit Strg+C"
(sleep 0.6 && xdg-open "http://127.0.0.1:${PORT}/" >/dev/null 2>&1 || true) &
cd "$DIR"
exec python3 -m http.server "$PORT" --bind 127.0.0.1
