-- Anonymous users are never staff (handle_new_user never flags them). Before
-- this release, the runtime DB bootstrap's founder heal could flag the oldest
-- user as staff even when that user was an anonymous visitor, so a site with
-- anonymous visitors before its first permanent sign-up could hold an
-- anonymous "staff" profile. That made every "nobody is staff yet" check (the
-- founder's sign-up notice, the bootstrap heal itself) answer wrongly.
--
-- Clear the flag. Anonymous users never get a kit_user_roles row (the role
-- sync trigger skips them), so no role changes here.
update public.profiles
   set is_staff = false
 where is_anonymous
   and is_staff;
