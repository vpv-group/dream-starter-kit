-- AI Chat 1.8.4 · an unverified channel link no longer moves anyone's chats.
--
-- Before 1.8.4, POST /channels/link linked any phone number or Slack user to
-- the signed-in caller without proof, and moved that contact's channel
-- threads into the caller's web/mobile history. The route is retired;
-- linking now needs a code sent from the contact (verified_at set).
--
-- Undo what unverified links did: their threads go back to the contact
-- (user_id null, shown in no one's history) and the contact is unlinked.
-- Verifying later (POST /channels/link/code) links it again and brings the
-- threads back. Verified contacts and web/native threads are untouched.
--
-- Data only (no schema change), safe to run again.

update public.mod_chat_threads t
set user_id = null
from public.mod_chat_channel_contacts c
where c.channel = t.channel
  and c.contact_key = t.contact_key
  and c.verified_at is null
  and t.user_id is not null
  and t.channel not in ('web', 'native');

update public.mod_chat_channel_contacts
set user_id = null
where verified_at is null
  and user_id is not null;
