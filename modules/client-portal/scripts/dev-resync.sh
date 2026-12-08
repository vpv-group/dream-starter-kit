#!/usr/bin/env bash
# Local development: re-materialize the client portal's migrations into the host and
# reset the local database (new migrations are append-only since v1.0.0).
# Run from the host repo root: modules/client-portal/scripts/dev-resync.sh
set -euo pipefail
root="$(git rev-parse --show-toplevel)"
cd "$root"
node -e '
const fs = require("fs");
const p = "modules/.mod-lock.json";
const lock = JSON.parse(fs.readFileSync(p, "utf8"));
for (const k of Object.keys(lock.pins)) if (k.startsWith("client-portal/")) delete lock.pins[k];
fs.writeFileSync(p, JSON.stringify(lock, null, 2) + "\n");
'
rm -f supabase/migrations/*_mod_client_portal_*.sql
pnpm mod sync
pnpm db:reset || true
# After the reset restarts containers, Kong can keep the old auth container's
# address and answer 502; restart it when auth isn't healthy.
# Uses this project's API port and Kong container (several local stacks can
# run side by side).
project_id="$(sed -n 's/^project_id *= *"\(.*\)"/\1/p' supabase/config.toml | head -1)"
api_port="$(awk '/^\[api\]/{f=1;next} /^\[/{f=0} f && /^port *=/{gsub(/[^0-9]/,"");print;exit}' supabase/config.toml)"
if [ "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:${api_port:-54321}/auth/v1/health")" != "200" ]; then
  docker restart "supabase_kong_${project_id}" >/dev/null 2>&1 || true
  sleep 5
fi
pnpm cms:migrate
