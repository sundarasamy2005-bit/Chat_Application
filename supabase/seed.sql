-- Optional staging seed data (safe to run multiple times).
-- Note: In Supabase, auth.users entries are created via Supabase Auth API / Studio.
-- Once test users exist in auth.users, the handle_new_auth_user trigger populates public.profiles.

-- Example: verify buckets exist
select id, name, public from storage.buckets where id in ('avatars', 'chat-attachments');
