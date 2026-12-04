import * as migration_initial from "./20260613_025126_ext_chat_adapter_slack_initial";
import * as migration_daily_outbound_quota from "./20261204_214656_mod_chat_adapter_slack_daily_outbound_quota";

export const migrations = [
  {
    up: migration_initial.up,
    down: migration_initial.down,
    name: "20260613_025126_ext_chat_adapter_slack_initial",
  },
  {
    up: migration_daily_outbound_quota.up,
    down: migration_daily_outbound_quota.down,
    name: "20261204_214656_mod_chat_adapter_slack_daily_outbound_quota",
  },
];
