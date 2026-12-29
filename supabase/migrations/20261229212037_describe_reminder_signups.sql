-- Adds a description to the reminder sign-ups table. Changes no data.
-- Also the first change applied by the Supabase GitHub integration, to check automatic deploys.
comment on table public.reminder_signups is 'MOT and service reminder sign-ups from the website. Added only through the site''s /api/reminders function.';
