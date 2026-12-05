#!/usr/bin/env bash
# Re-apply thin @acme/ui re-exports after `shadcn add @plate/… -o`.
# Keep Plate's own node/toolbar components; only restore shared primitives.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UI="$ROOT/components/ui"

write_adapter() {
  local name="$1"
  local export_path="$2"
  printf 'export * from "%s";\n' "$export_path" >"$UI/$name.tsx"
}

mkdir -p "$UI"
write_adapter alert-dialog "@acme/ui/alert-dialog"
write_adapter avatar "@acme/ui/avatar"
write_adapter button "@acme/ui/button"
write_adapter calendar "@acme/ui/calendar"
write_adapter checkbox "@acme/ui/checkbox"
write_adapter command "@acme/ui/command"
write_adapter dialog "@acme/ui/dialog"
write_adapter dropdown-menu "@acme/ui/dropdown-menu"
write_adapter input "@acme/ui/input"
write_adapter popover "@acme/ui/popover"
write_adapter select "@acme/ui/select"
write_adapter separator "@acme/ui/separator"
write_adapter tooltip "@acme/ui/tooltip"

# Plate `@/lib/utils` → kit `cn`
mkdir -p "$ROOT/lib"
printf 'export { cn } from "@acme/ui";\n' >"$ROOT/lib/utils.ts"

# Some registry files land with a bare `from "cn"` (broken alias). Point them
# at the local utils shim so Turbopack can resolve.
while IFS= read -r -d '' f; do
  perl -pi -e 's/from ["'\'']cn["'\'']/from "..\/..\/lib\/utils"/g' "$f"
done < <(find "$ROOT/components" -name '*.tsx' -print0 2>/dev/null)

echo "Restored kit UI adapters under $UI"
