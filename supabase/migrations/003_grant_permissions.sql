-- ============================================================================
-- Migration 003: Grant Schema & Table Permissions + Broaden Avatar MIME Types
-- Fixes: 42501 permission denied for table profiles
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all routines in schema public to service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;

-- Allow any image format (PNG, JPG, WebP, GIF, AVIF, BMP, etc.) in avatars bucket
update storage.buckets
set allowed_mime_types = null
where id = 'avatars';
