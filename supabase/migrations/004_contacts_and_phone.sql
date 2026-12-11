-- ============================================================================
-- Migration 004: User Contacts Sync & Phone Number Search in Supabase
-- ============================================================================

alter table public.profiles
  add column if not exists phone text;

create index if not exists idx_profiles_phone on public.profiles (phone);

create table if not exists public.user_contacts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  contact_name text not null,
  phone_number text not null default '',
  email text not null default '',
  matched_user_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (owner_id, contact_name, phone_number)
);

create index if not exists idx_user_contacts_owner on public.user_contacts (owner_id);
create index if not exists idx_user_contacts_name on public.user_contacts (contact_name);
create index if not exists idx_user_contacts_phone on public.user_contacts (phone_number);

alter table public.user_contacts enable row level security;

create policy "contacts_select_own" on public.user_contacts
  for select to authenticated using ((select auth.uid()) = owner_id);

create policy "contacts_insert_own" on public.user_contacts
  for insert to authenticated with check ((select auth.uid()) = owner_id);

create policy "contacts_update_own" on public.user_contacts
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "contacts_delete_own" on public.user_contacts
  for delete to authenticated using ((select auth.uid()) = owner_id);

grant all privileges on table public.user_contacts to service_role;
grant select, insert, update, delete on table public.user_contacts to authenticated;
