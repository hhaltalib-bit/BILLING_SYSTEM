-- ════════════════════════════════════════════════════════════
-- 009 — Sign-up no longer fails on a username collision
-- Run once in the Supabase SQL Editor (after 002). Safe to re-run.
--
-- handle_new_user (migration 002) sets profiles.username from the e-mail's
-- local part, and profiles.username was UNIQUE. So after ali@gmail.com
-- signed up, ali@yahoo.com failed with "Database error saving new user".
--
-- username is display-only (the app never looks users up by it; the UUID id
-- is the identifier), so the uniqueness rule is simply removed.
--
-- handle_new_user itself is NOT changed: 002's version already
--   * always sets role = 'user' (never from metadata),
--   * keeps full_name, and
--   * creates the user's 4 wallets.
-- ════════════════════════════════════════════════════════════

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_username_key;

-- Check (should return no rows):
-- SELECT conname FROM pg_constraint
--  WHERE conrelid = 'public.profiles'::regclass AND contype = 'u';
