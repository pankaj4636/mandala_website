-- Run once in the Supabase SQL editor to make someone an admin (FR-AD-01). Up to 3 admins are expected.
-- 1. Authentication > Users > Add user (or let them sign in once on /account so the user exists).
-- 2. Replace the email below and run:
update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role": "admin"}'::jsonb
 where email = 'artist@example.com';
-- To remove admin access:
-- update auth.users set raw_app_meta_data = raw_app_meta_data - 'role' where email = '...';
-- Sessions: set Authentication > Sessions > "Time-box user sessions" to 7 days (604800 s) so admin logins expire weekly.
