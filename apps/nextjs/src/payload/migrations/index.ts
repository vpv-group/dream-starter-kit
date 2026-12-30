import * as migration_20260609_224708_initial from './20260609_224708_initial';
import * as migration_20260610_212512_full_registry from './20260610_212512_full_registry';
import * as migration_20260610_221650_globals_extensions from './20260610_221650_globals_extensions';
import * as migration_20260610_230000_repair_migration_ledger from './20260610_230000_repair_migration_ledger';
import * as migration_20260611_222956_extensions_framework from './20260611_222956_extensions_framework';
import * as migration_20260612_015425_ext_chat_settings from './20260612_015425_ext_chat_settings';
import * as migration_20260612_023534_ext_billing from './20260612_023534_ext_billing';
import * as migration_20260612_032502_drop_ext_demo from './20260612_032502_drop_ext_demo';
import * as migration_20260612_222154_add_item_tooltip from './20260612_222154_add_item_tooltip';
import * as migration_20260613_021834_ext_chat_skills_and_settings_tabs from './20260613_021834_ext_chat_skills_and_settings_tabs';
import * as migration_20260613_023123_ext_docs_initial from './20260613_023123_ext_docs_initial';
import * as migration_20260613_025126_ext_chat_adapter_slack_initial from './20260613_025126_ext_chat_adapter_slack_initial';
import * as migration_20260613_025129_ext_chat_adapter_sendblue_initial from './20260613_025129_ext_chat_adapter_sendblue_initial';
import * as migration_20260613_161650_ai_chat_adapter_settings_tabs from './20260613_161650_ai_chat_adapter_settings_tabs';
import * as migration_20260620_212733_image_generation from './20260620_212733_image_generation';
import * as migration_20260624_000100_drop_favorites from './20260624_000100_drop_favorites';
import * as migration_20260624_151421_image_audit_settings from './20260624_151421_image_audit_settings';
import * as migration_20260702_173249_authentication_settings from './20260702_173249_authentication_settings';
import * as migration_20260827_194320_legal_pages from './20260827_194320_legal_pages';
import * as migration_20260827_194500_move_legal_docs from './20260827_194500_move_legal_docs';
import * as migration_20261103_222708_payload_3_92_object_key from './20261103_222708_payload_3_92_object_key';
import * as migration_20261117_200000_rename_extensions_to_modules from './20261117_200000_rename_extensions_to_modules';
import * as migration_20261117_212656_dream_brand_theme_defaults from './20261117_212656_dream_brand_theme_defaults';
import * as migration_20261117_212755_dream_brand_serif_default from './20261117_212755_dream_brand_serif_default';
import * as migration_20261117_222758_sync_snapshot_after_module_rename from './20261117_222758_sync_snapshot_after_module_rename';
import * as migration_20261118_231216_workspaces_account_model from './20261118_231216_workspaces_account_model';
import * as migration_20261122_193348_dream_site from './20261122_193348_dream_site';
import * as migration_20261124_153215_module_settings from './20261124_153215_module_settings';
import * as migration_20261125_024658_native_navigation from './20261125_024658_native_navigation';
import * as migration_20261125_232648_jobs_tasks from './20261125_232648_jobs_tasks';
import * as migration_20261125_233209_indexes_and_counters from './20261125_233209_indexes_and_counters';
import * as migration_20261125_234244_jobs_tasks_2 from './20261125_234244_jobs_tasks_2';
import * as migration_20261126_024654_notifications_attempts_receipts from './20261126_024654_notifications_attempts_receipts';
import * as migration_20261126_040551_nav_groups from './20261126_040551_nav_groups';
import * as migration_20261126_193316_billing_provider_adapters from './20261126_193316_billing_provider_adapters';
import * as migration_20261127_174251_sync_snapshot_after_billing_adapters from './20261127_174251_sync_snapshot_after_billing_adapters';
import * as migration_20261127_180845_sync_snapshot_after_feedback_removal from './20261127_180845_sync_snapshot_after_feedback_removal';
import * as migration_20261128_010900_payload_3_94_identifier_names from './20261128_010900_payload_3_94_identifier_names';
import * as migration_20261128_214148_admin_theme_colors from './20261128_214148_admin_theme_colors';
import * as migration_20261128_234322_saved_list_views from './20261128_234322_saved_list_views';
import * as migration_20261129_042114_admin_moderation_history from './20261129_042114_admin_moderation_history';
import * as migration_20261129_042126_mod_billing_plan_coupon_history from './20261129_042126_mod_billing_plan_coupon_history';
import * as migration_20261129_064716_saved_views_more_lists from './20261129_064716_saved_views_more_lists';
import * as migration_20261129_072330_admin_search_indexes from './20261129_072330_admin_search_indexes';
import * as migration_20261129_072335_mod_docs_title_index from './20261129_072335_mod_docs_title_index';
import * as migration_20261129_165513_ai_models_5_5 from './20261129_165513_ai_models_5_5';
import * as migration_20261129_165514_ai_models_5_5_defaults from './20261129_165514_ai_models_5_5_defaults';
import * as migration_20261129_165536_mod_chat_ai_models_5_5 from './20261129_165536_mod_chat_ai_models_5_5';
import * as migration_20261129_165537_mod_chat_ai_models_5_5_defaults from './20261129_165537_mod_chat_ai_models_5_5_defaults';
import * as migration_20261129_174610_mod_chat_knowledge_paywall from './20261129_174610_mod_chat_knowledge_paywall';
import * as migration_20261130_224820_workspace_on_signup from './20261130_224820_workspace_on_signup';
import * as migration_20261204_214656_mod_chat_adapter_slack_daily_outbound_quota from './20261204_214656_mod_chat_adapter_slack_daily_outbound_quota';
import * as migration_20261204_222731_roles_permissions from './20261204_222731_roles_permissions';
import * as migration_20261215_145537_dream_site_registry_details from './20261215_145537_dream_site_registry_details';
import * as migration_20261219_004014_auth_payments_create_accounts from './20261219_004014_auth_payments_create_accounts';
import * as migration_20261225_032627_sign_up_copy from './20261225_032627_sign_up_copy';
import * as migration_20261226_045919_welcome_slides from './20261226_045919_welcome_slides';
import * as migration_20261226_163142_verified_phone from './20261226_163142_verified_phone';
import * as migration_20261226_190129_facebook_sign_in from './20261226_190129_facebook_sign_in';
import * as migration_20261229_184902_mod_chat_rolling_meter from './20261229_184902_mod_chat_rolling_meter';
import * as migration_20261229_194411_mod_chat_welcome from './20261229_194411_mod_chat_welcome';

export const migrations = [
  {
    up: migration_20260609_224708_initial.up,
    down: migration_20260609_224708_initial.down,
    name: '20260609_224708_initial',
  },
  {
    up: migration_20260610_212512_full_registry.up,
    down: migration_20260610_212512_full_registry.down,
    name: '20260610_212512_full_registry',
  },
  {
    up: migration_20260610_221650_globals_extensions.up,
    down: migration_20260610_221650_globals_extensions.down,
    name: '20260610_221650_globals_extensions',
  },
  {
    up: migration_20260610_230000_repair_migration_ledger.up,
    down: migration_20260610_230000_repair_migration_ledger.down,
    name: '20260610_230000_repair_migration_ledger',
  },
  {
    up: migration_20260611_222956_extensions_framework.up,
    down: migration_20260611_222956_extensions_framework.down,
    name: '20260611_222956_extensions_framework',
  },
  {
    up: migration_20260612_015425_ext_chat_settings.up,
    down: migration_20260612_015425_ext_chat_settings.down,
    name: '20260612_015425_ext_chat_settings',
  },
  {
    up: migration_20260612_023534_ext_billing.up,
    down: migration_20260612_023534_ext_billing.down,
    name: '20260612_023534_ext_billing',
  },
  {
    up: migration_20260612_032502_drop_ext_demo.up,
    down: migration_20260612_032502_drop_ext_demo.down,
    name: '20260612_032502_drop_ext_demo',
  },
  {
    up: migration_20260612_222154_add_item_tooltip.up,
    down: migration_20260612_222154_add_item_tooltip.down,
    name: '20260612_222154_add_item_tooltip',
  },
  {
    up: migration_20260613_021834_ext_chat_skills_and_settings_tabs.up,
    down: migration_20260613_021834_ext_chat_skills_and_settings_tabs.down,
    name: '20260613_021834_ext_chat_skills_and_settings_tabs',
  },
  {
    up: migration_20260613_023123_ext_docs_initial.up,
    down: migration_20260613_023123_ext_docs_initial.down,
    name: '20260613_023123_ext_docs_initial',
  },
  {
    up: migration_20260613_025126_ext_chat_adapter_slack_initial.up,
    down: migration_20260613_025126_ext_chat_adapter_slack_initial.down,
    name: '20260613_025126_ext_chat_adapter_slack_initial',
  },
  {
    up: migration_20260613_025129_ext_chat_adapter_sendblue_initial.up,
    down: migration_20260613_025129_ext_chat_adapter_sendblue_initial.down,
    name: '20260613_025129_ext_chat_adapter_sendblue_initial',
  },
  {
    up: migration_20260613_161650_ai_chat_adapter_settings_tabs.up,
    down: migration_20260613_161650_ai_chat_adapter_settings_tabs.down,
    name: '20260613_161650_ai_chat_adapter_settings_tabs',
  },
  {
    up: migration_20260620_212733_image_generation.up,
    down: migration_20260620_212733_image_generation.down,
    name: '20260620_212733_image_generation',
  },
  {
    up: migration_20260624_000100_drop_favorites.up,
    down: migration_20260624_000100_drop_favorites.down,
    name: '20260624_000100_drop_favorites',
  },
  {
    up: migration_20260624_151421_image_audit_settings.up,
    down: migration_20260624_151421_image_audit_settings.down,
    name: '20260624_151421_image_audit_settings',
  },
  {
    up: migration_20260702_173249_authentication_settings.up,
    down: migration_20260702_173249_authentication_settings.down,
    name: '20260702_173249_authentication_settings',
  },
  {
    up: migration_20260827_194320_legal_pages.up,
    down: migration_20260827_194320_legal_pages.down,
    name: '20260827_194320_legal_pages',
  },
  {
    up: migration_20260827_194500_move_legal_docs.up,
    down: migration_20260827_194500_move_legal_docs.down,
    name: '20260827_194500_move_legal_docs',
  },
  {
    up: migration_20261103_222708_payload_3_92_object_key.up,
    down: migration_20261103_222708_payload_3_92_object_key.down,
    name: '20261103_222708_payload_3_92_object_key',
  },
  {
    up: migration_20261117_200000_rename_extensions_to_modules.up,
    down: migration_20261117_200000_rename_extensions_to_modules.down,
    name: '20261117_200000_rename_extensions_to_modules',
  },
  {
    up: migration_20261117_212656_dream_brand_theme_defaults.up,
    down: migration_20261117_212656_dream_brand_theme_defaults.down,
    name: '20261117_212656_dream_brand_theme_defaults',
  },
  {
    up: migration_20261117_212755_dream_brand_serif_default.up,
    down: migration_20261117_212755_dream_brand_serif_default.down,
    name: '20261117_212755_dream_brand_serif_default',
  },
  {
    up: migration_20261117_222758_sync_snapshot_after_module_rename.up,
    down: migration_20261117_222758_sync_snapshot_after_module_rename.down,
    name: '20261117_222758_sync_snapshot_after_module_rename',
  },
  {
    up: migration_20261118_231216_workspaces_account_model.up,
    down: migration_20261118_231216_workspaces_account_model.down,
    name: '20261118_231216_workspaces_account_model',
  },
  {
    up: migration_20261122_193348_dream_site.up,
    down: migration_20261122_193348_dream_site.down,
    name: '20261122_193348_dream_site',
  },
  {
    up: migration_20261124_153215_module_settings.up,
    down: migration_20261124_153215_module_settings.down,
    name: '20261124_153215_module_settings',
  },
  {
    up: migration_20261125_024658_native_navigation.up,
    down: migration_20261125_024658_native_navigation.down,
    name: '20261125_024658_native_navigation',
  },
  {
    up: migration_20261125_232648_jobs_tasks.up,
    down: migration_20261125_232648_jobs_tasks.down,
    name: '20261125_232648_jobs_tasks',
  },
  {
    up: migration_20261125_233209_indexes_and_counters.up,
    down: migration_20261125_233209_indexes_and_counters.down,
    name: '20261125_233209_indexes_and_counters',
  },
  {
    up: migration_20261125_234244_jobs_tasks_2.up,
    down: migration_20261125_234244_jobs_tasks_2.down,
    name: '20261125_234244_jobs_tasks_2',
  },
  {
    up: migration_20261126_024654_notifications_attempts_receipts.up,
    down: migration_20261126_024654_notifications_attempts_receipts.down,
    name: '20261126_024654_notifications_attempts_receipts',
  },
  {
    up: migration_20261126_040551_nav_groups.up,
    down: migration_20261126_040551_nav_groups.down,
    name: '20261126_040551_nav_groups',
  },
  {
    up: migration_20261126_193316_billing_provider_adapters.up,
    down: migration_20261126_193316_billing_provider_adapters.down,
    name: '20261126_193316_billing_provider_adapters',
  },
  {
    up: migration_20261127_174251_sync_snapshot_after_billing_adapters.up,
    down: migration_20261127_174251_sync_snapshot_after_billing_adapters.down,
    name: '20261127_174251_sync_snapshot_after_billing_adapters',
  },
  {
    up: migration_20261127_180845_sync_snapshot_after_feedback_removal.up,
    down: migration_20261127_180845_sync_snapshot_after_feedback_removal.down,
    name: '20261127_180845_sync_snapshot_after_feedback_removal',
  },
  {
    up: migration_20261128_010900_payload_3_94_identifier_names.up,
    down: migration_20261128_010900_payload_3_94_identifier_names.down,
    name: '20261128_010900_payload_3_94_identifier_names',
  },
  {
    up: migration_20261128_214148_admin_theme_colors.up,
    down: migration_20261128_214148_admin_theme_colors.down,
    name: '20261128_214148_admin_theme_colors',
  },
  {
    up: migration_20261128_234322_saved_list_views.up,
    down: migration_20261128_234322_saved_list_views.down,
    name: '20261128_234322_saved_list_views',
  },
  {
    up: migration_20261129_042114_admin_moderation_history.up,
    down: migration_20261129_042114_admin_moderation_history.down,
    name: '20261129_042114_admin_moderation_history',
  },
  {
    up: migration_20261129_042126_mod_billing_plan_coupon_history.up,
    down: migration_20261129_042126_mod_billing_plan_coupon_history.down,
    name: '20261129_042126_mod_billing_plan_coupon_history',
  },
  {
    up: migration_20261129_064716_saved_views_more_lists.up,
    down: migration_20261129_064716_saved_views_more_lists.down,
    name: '20261129_064716_saved_views_more_lists',
  },
  {
    up: migration_20261129_072330_admin_search_indexes.up,
    down: migration_20261129_072330_admin_search_indexes.down,
    name: '20261129_072330_admin_search_indexes',
  },
  {
    up: migration_20261129_072335_mod_docs_title_index.up,
    down: migration_20261129_072335_mod_docs_title_index.down,
    name: '20261129_072335_mod_docs_title_index',
  },
  {
    up: migration_20261129_165513_ai_models_5_5.up,
    down: migration_20261129_165513_ai_models_5_5.down,
    name: '20261129_165513_ai_models_5_5',
  },
  {
    up: migration_20261129_165514_ai_models_5_5_defaults.up,
    down: migration_20261129_165514_ai_models_5_5_defaults.down,
    name: '20261129_165514_ai_models_5_5_defaults',
  },
  {
    up: migration_20261129_165536_mod_chat_ai_models_5_5.up,
    down: migration_20261129_165536_mod_chat_ai_models_5_5.down,
    name: '20261129_165536_mod_chat_ai_models_5_5',
  },
  {
    up: migration_20261129_165537_mod_chat_ai_models_5_5_defaults.up,
    down: migration_20261129_165537_mod_chat_ai_models_5_5_defaults.down,
    name: '20261129_165537_mod_chat_ai_models_5_5_defaults',
  },
  {
    up: migration_20261129_174610_mod_chat_knowledge_paywall.up,
    down: migration_20261129_174610_mod_chat_knowledge_paywall.down,
    name: '20261129_174610_mod_chat_knowledge_paywall',
  },
  {
    up: migration_20261130_224820_workspace_on_signup.up,
    down: migration_20261130_224820_workspace_on_signup.down,
    name: '20261130_224820_workspace_on_signup',
  },
  {
    up: migration_20261204_214656_mod_chat_adapter_slack_daily_outbound_quota.up,
    down: migration_20261204_214656_mod_chat_adapter_slack_daily_outbound_quota.down,
    name: '20261204_214656_mod_chat_adapter_slack_daily_outbound_quota',
  },
  {
    up: migration_20261204_222731_roles_permissions.up,
    down: migration_20261204_222731_roles_permissions.down,
    name: '20261204_222731_roles_permissions',
  },
  {
    up: migration_20261215_145537_dream_site_registry_details.up,
    down: migration_20261215_145537_dream_site_registry_details.down,
    name: '20261215_145537_dream_site_registry_details',
  },
  {
    up: migration_20261219_004014_auth_payments_create_accounts.up,
    down: migration_20261219_004014_auth_payments_create_accounts.down,
    name: '20261219_004014_auth_payments_create_accounts',
  },
  {
    up: migration_20261225_032627_sign_up_copy.up,
    down: migration_20261225_032627_sign_up_copy.down,
    name: '20261225_032627_sign_up_copy',
  },
  {
    up: migration_20261226_045919_welcome_slides.up,
    down: migration_20261226_045919_welcome_slides.down,
    name: '20261226_045919_welcome_slides',
  },
  {
    up: migration_20261226_163142_verified_phone.up,
    down: migration_20261226_163142_verified_phone.down,
    name: '20261226_163142_verified_phone',
  },
  {
    up: migration_20261226_190129_facebook_sign_in.up,
    down: migration_20261226_190129_facebook_sign_in.down,
    name: '20261226_190129_facebook_sign_in',
  },
  {
    up: migration_20261229_184902_mod_chat_rolling_meter.up,
    down: migration_20261229_184902_mod_chat_rolling_meter.down,
    name: '20261229_184902_mod_chat_rolling_meter',
  },
  {
    up: migration_20261229_194411_mod_chat_welcome.up,
    down: migration_20261229_194411_mod_chat_welcome.down,
    name: '20261229_194411_mod_chat_welcome'
  },
];
