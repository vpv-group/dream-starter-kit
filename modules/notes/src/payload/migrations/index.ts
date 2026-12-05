import * as migration_20261205_030649_mod_notes_notes_settings from "./20261205_030649_mod_notes_notes_settings";

/**
 * Payload (cms-schema) migrations shipped by this module — merged into the
 * host's prodMigrations by the generated payload registry. Generated with
 * `pnpm mod payload-migrate`; the paired .json snapshot stays in the host's
 * payload/migrations dir. Never hand-edit migration files.
 */
export const migrations = [
  {
    up: migration_20261205_030649_mod_notes_notes_settings.up,
    down: migration_20261205_030649_mod_notes_notes_settings.down,
    name: "20261205_030649_mod_notes_notes_settings",
  },
];
