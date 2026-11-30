#!/bin/bash
# Dijalankan panel Pterodactyl setiap server Mimi dinyalakan.
# Web (dist/) sudah jadi di repo; yang dibangun di sini hanya server, dan hanya bila kodenya berubah.
set -euo pipefail
cd /home/container

if [[ -d .git && "${AUTO_UPDATE:-1}" == "1" ]]; then
  git pull --ff-only || echo "[mimi] git pull gagal, lanjut dengan versi yang sudah ada"
fi

cd server
# Paket dipasang ulang hanya bila package-lock berubah; kode dibangun ulang bila commit berubah.
lock="$(sha1sum package-lock.json | cut -c1-12)"
if [[ ! -d node_modules || "$(cat .lock 2>/dev/null || true)" != "$lock" ]]; then
  echo "[mimi] Memasang paket server..."
  npm ci --no-audit --no-fund
  echo "$lock" > .lock
  rm -f .built
fi
head="$(git rev-parse HEAD 2>/dev/null || echo lokal)"
if [[ ! -f dist/src/main.js || "$(cat .built 2>/dev/null || true)" != "$head" ]]; then
  echo "[mimi] Membangun server..."
  npm run build
  echo "$head" > .built
fi

mkdir -p /home/container/data
# Rahasia tambahan (mis. BACKUP_PASSPHRASE) boleh ditaruh di data/mimi.env lewat File Manager panel.
# Folder data tidak ikut git, jadi isinya tidak pernah ter-commit.
if [[ -f /home/container/data/mimi.env ]]; then
  set -a; source /home/container/data/mimi.env; set +a
fi
export NODE_ENV=production
export PORT="${SERVER_PORT:-3000}"
export DATABASE_PATH=/home/container/data/mimi.sqlite
export STATIC_DIR=/home/container/dist
exec node dist/src/main.js
