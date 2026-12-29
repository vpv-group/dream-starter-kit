import * as migration_20260612_015425_ext_chat_settings from "./20260612_015425_ext_chat_settings";
import * as migration_20260613_021834_ext_chat_skills_and_settings_tabs from "./20260613_021834_ext_chat_skills_and_settings_tabs";
import * as migration_20261129_165536_mod_chat_ai_models_5_5 from "./20261129_165536_mod_chat_ai_models_5_5";
import * as migration_20261129_165537_mod_chat_ai_models_5_5_defaults from "./20261129_165537_mod_chat_ai_models_5_5_defaults";
import * as migration_20261129_174610_mod_chat_knowledge_paywall from "./20261129_174610_mod_chat_knowledge_paywall";
import * as migration_20261229_184902_mod_chat_rolling_meter from "./20261229_184902_mod_chat_rolling_meter";
import * as migration_20261229_194411_mod_chat_welcome from "./20261229_194411_mod_chat_welcome";

/**
 * Payload (cms-schema) migrations shipped by this module — merged into the
 * host's prodMigrations by the generated payload registry, sorted by the
 * timestamp prefix (docs/MODULES-PLAN.md §3.2). Generated with
 * `payload migrate:create` and relocated here; the paired .json snapshot
 * stays in the host's payload/migrations dir so future schema diffs stay
 * continuous. Never hand-edit migration files.
 */
export const migrations = [
  {
    up: migration_20260612_015425_ext_chat_settings.up,
    down: migration_20260612_015425_ext_chat_settings.down,
    name: "20260612_015425_ext_chat_settings",
  },
  {
    up: migration_20260613_021834_ext_chat_skills_and_settings_tabs.up,
    down: migration_20260613_021834_ext_chat_skills_and_settings_tabs.down,
    name: "20260613_021834_ext_chat_skills_and_settings_tabs",
  },
  {
    up: migration_20261129_165536_mod_chat_ai_models_5_5.up,
    down: migration_20261129_165536_mod_chat_ai_models_5_5.down,
    name: "20261129_165536_mod_chat_ai_models_5_5",
  },
  {
    up: migration_20261129_165537_mod_chat_ai_models_5_5_defaults.up,
    down: migration_20261129_165537_mod_chat_ai_models_5_5_defaults.down,
    name: "20261129_165537_mod_chat_ai_models_5_5_defaults",
  },
  {
    up: migration_20261129_174610_mod_chat_knowledge_paywall.up,
    down: migration_20261129_174610_mod_chat_knowledge_paywall.down,
    name: "20261129_174610_mod_chat_knowledge_paywall",
  },
  {
    up: migration_20261229_184902_mod_chat_rolling_meter.up,
    down: migration_20261229_184902_mod_chat_rolling_meter.down,
    name: "20261229_184902_mod_chat_rolling_meter",
  },
  {
    up: migration_20261229_194411_mod_chat_welcome.up,
    down: migration_20261229_194411_mod_chat_welcome.down,
    name: "20261229_194411_mod_chat_welcome",
  },
];
