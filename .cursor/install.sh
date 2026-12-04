#!/usr/bin/env bash
# Cloud Agent install: runs once per environment build (and on boots without a
# build), then the disk is snapshotted. Idempotent; starts nothing that must
# outlive it. Per-boot services live in .cursor/start.sh.
set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)"

log() { echo "[cloud-install] $*"; }

log "pnpm install"
corepack enable 2>/dev/null || sudo env "PATH=$PATH" corepack enable
pnpm install --frozen-lockfile --prefer-offline

if ! command -v dockerd >/dev/null 2>&1; then
  log "installing Docker"
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io iptables
fi
# Docker inside the agent VM needs the legacy iptables backend.
sudo update-alternatives --set iptables /usr/sbin/iptables-legacy >/dev/null 2>&1 || true
sudo update-alternatives --set ip6tables /usr/sbin/ip6tables-legacy >/dev/null 2>&1 || true

# Same pin the CI and `pnpm dev:setup` use (.github/workflows/ci.yml).
want=$(sed -n '/supabase\/setup-cli/,$p' .github/workflows/ci.yml | sed -n 's/^ *version: *\([0-9.]*\).*/\1/p' | head -1)
if [ -z "$want" ]; then
  echo "[cloud-install] could not read the pinned Supabase CLI version from ci.yml" >&2
  exit 1
fi
if [ "$(supabase --version 2>/dev/null || true)" != "$want" ]; then
  log "installing Supabase CLI $want"
  sudo env "PATH=$PATH" npm install -g "supabase@$want"
fi

log "installing Playwright Chromium"
(cd tooling/web-e2e && pnpm exec playwright install --with-deps chromium)

# Warm the Supabase images so boots don't pull them. Best effort: the start
# script pulls whatever is missing.
log "pre-pulling Supabase images (best effort)"
(
  started_here=0
  if ! docker info >/dev/null 2>&1; then
    sudo rm -f /var/run/docker.pid
    sudo sh -c 'nohup dockerd >/tmp/dockerd-install.log 2>&1 &'
    started_here=1
    for _ in $(seq 1 60); do
      sudo docker info >/dev/null 2>&1 && break
      sleep 2
    done
    sudo chmod 666 /var/run/docker.sock
  fi
  supabase start -x edge-runtime
  supabase stop --no-backup
  if [ "$started_here" = "1" ]; then
    sudo pkill -x dockerd || true
    sleep 3
  fi
) || log "image pre-pull skipped"

log "done"
