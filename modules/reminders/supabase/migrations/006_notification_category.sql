-- Register the category reminders already emits (`reminders.due`, sent by the
-- cron route through notify()). Unregistered categories still deliver, but
-- they're missing from the categories list people choose from.
select public.mod_notifications_register_category(
  'reminders.due', 'reminders', 'Reminders',
  'A reminder you scheduled is due.', 'everyone', '{in_app,push}', false);
