#!/usr/bin/env bash
# Cloud Agent start: runs detached on every boot. Brings up Docker, the local
# Supabase stack (.env, migrations, dev admin: `pnpm dev:setup --profile cloud`)
# and the Next.js dev server in a tmux session named "web".
# Output: /tmp/cursor/start-user/start-user.log. Web log: /tmp/web.log.
set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"

if ! docker info >/dev/null 2>&1; then
  sudo rm -f /var/run/docker.pid
  sudo sh -c 'nohup dockerd >/tmp/dockerd.log 2>&1 &'
  for _ in $(seq 1 60); do
    sudo docker info >/dev/null 2>&1 && break
    sleep 2
  done
  sudo chmod 666 /var/run/docker.sock
fi

pnpm dev:setup --profile cloud

tmux has-session -t web 2>/dev/null ||
  tmux new-session -d -s web -c "$PWD" 'pnpm dev:next 2>&1 | tee /tmp/web.log'
echo "[cloud-start] ready: web :3000, Supabase API :54321, Studio :54323, Mailpit :54324"
