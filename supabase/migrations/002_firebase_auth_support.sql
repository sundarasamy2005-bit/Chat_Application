-- ============================================================================
-- Migration 002: Support Firebase Authentication as the Sole Auth Provider
-- Maps Firebase UIDs (string) to internal UUID profile IDs so all existing
-- UUID foreign keys (conversations, messages, receipts) remain intact.
-- ============================================================================

alter table public.profiles
  drop constraint if exists profiles_id_fkey;

alter table public.profiles
  alter column id set default gen_random_uuid();

alter table public.profiles
  add column if not exists firebase_uid text unique;

create index if not exists idx_profiles_firebase_uid on public.profiles (firebase_uid);
