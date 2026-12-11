-- ============================================================================
-- ChatSphere Initial PostgreSQL Schema, Indexes, RLS Policies & Storage
-- ============================================================================

create extension if not exists "pgcrypto";
create schema if not exists private;

-- ----------------------------------------------------------------------------
-- 1. Tables
-- ----------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  full_name text not null default '',
  email text not null unique,
  avatar_url text,
  bio text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  name text,
  conversation_type text not null check (conversation_type in ('direct', 'group')),
  avatar_url text,
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  joined_at timestamptz not null default now(),
  unique (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '',
  message_type text not null default 'text' check (message_type in ('text', 'image', 'file', 'system')),
  reply_to_id uuid references public.messages(id) on delete set null,
  forwarded_from_id uuid references public.messages(id) on delete set null,
  client_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (conversation_id, sender_id, client_message_id)
);

create table if not exists public.message_receipts (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  delivered_at timestamptz,
  read_at timestamptz,
  unique (message_id, user_id)
);

create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  file_type text not null,
  file_size bigint not null check (file_size >= 0 and file_size <= 26214400),
  created_at timestamptz not null default now()
);

create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

create table if not exists public.message_hidden_for (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (message_id, user_id)
);

create table if not exists public.blocked_users (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  reported_id uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. Indexes for Performance & Pagination
-- ----------------------------------------------------------------------------

create index if not exists idx_profiles_username on public.profiles (username);
create index if not exists idx_conv_members_user on public.conversation_members (user_id, conversation_id);
create index if not exists idx_messages_conv_created on public.messages (conversation_id, created_at desc);
create index if not exists idx_messages_sender on public.messages (sender_id);
create index if not exists idx_messages_content_search on public.messages using gin (to_tsvector('english', content));
create index if not exists idx_receipts_msg_user on public.message_receipts (message_id, user_id);
create index if not exists idx_attachments_msg on public.attachments (message_id);
create index if not exists idx_reactions_msg on public.message_reactions (message_id);
create index if not exists idx_audit_logs_actor_created on public.audit_logs (actor_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 3. Automatic Timestamp & Auth Profile Triggers
-- ----------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_messages_updated_at on public.messages;
create trigger trg_messages_updated_at
  before update on public.messages
  for each row execute function public.set_updated_at();

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
begin
  base_username := coalesce(
    nullif(lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', ''), '[^a-z0-9_]', '', 'g')), ''),
    'user_' || substr(replace(new.id::text, '-', ''), 1, 8)
  );

  insert into public.profiles (id, username, full_name, email)
  values (
    new.id,
    base_username,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.email, '')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 4. Private Helper Functions for RLS (Non-exposed schema, checks auth.uid())
-- ----------------------------------------------------------------------------

create or replace function private.is_conversation_member(conv_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = conv_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_conversation_admin(conv_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.conversation_members cm
    where cm.conversation_id = conv_id
      and cm.user_id = (select auth.uid())
      and cm.role = 'admin'
  );
$$;

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS)
-- ----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_receipts enable row level security;
alter table public.attachments enable row level security;
alter table public.message_reactions enable row level security;
alter table public.message_hidden_for enable row level security;
alter table public.blocked_users enable row level security;
alter table public.user_reports enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles
create policy "profiles_select_authenticated" on public.profiles
  for select to authenticated using (true);

create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);

create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Conversations
create policy "conversations_select_member" on public.conversations
  for select to authenticated
  using (private.is_conversation_member(id));

create policy "conversations_insert_creator" on public.conversations
  for insert to authenticated
  with check ((select auth.uid()) = created_by);

create policy "conversations_update_admin" on public.conversations
  for update to authenticated
  using (private.is_conversation_admin(id))
  with check (private.is_conversation_admin(id));

-- Conversation Members
create policy "conv_members_select_member" on public.conversation_members
  for select to authenticated
  using (private.is_conversation_member(conversation_id));

create policy "conv_members_insert_admin_or_creator" on public.conversation_members
  for insert to authenticated
  with check (
    private.is_conversation_admin(conversation_id)
    or (select auth.uid()) = user_id
  );

create policy "conv_members_delete_admin_or_self" on public.conversation_members
  for delete to authenticated
  using (
    private.is_conversation_admin(conversation_id)
    or (select auth.uid()) = user_id
  );

-- Messages
create policy "messages_select_member" on public.messages
  for select to authenticated
  using (private.is_conversation_member(conversation_id));

create policy "messages_insert_member" on public.messages
  for insert to authenticated
  with check (
    (select auth.uid()) = sender_id
    and private.is_conversation_member(conversation_id)
  );

create policy "messages_update_sender" on public.messages
  for update to authenticated
  using ((select auth.uid()) = sender_id)
  with check ((select auth.uid()) = sender_id);

-- Message Receipts
create policy "receipts_select_member" on public.message_receipts
  for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id and private.is_conversation_member(m.conversation_id)
    )
  );

create policy "receipts_insert_own" on public.message_receipts
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "receipts_update_own" on public.message_receipts
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Attachments
create policy "attachments_select_member" on public.attachments
  for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id and private.is_conversation_member(m.conversation_id)
    )
  );

create policy "attachments_insert_sender" on public.attachments
  for insert to authenticated
  with check (
    exists (
      select 1 from public.messages m
      where m.id = message_id and m.sender_id = (select auth.uid())
    )
  );

-- Reactions
create policy "reactions_select_member" on public.message_reactions
  for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id and private.is_conversation_member(m.conversation_id)
    )
  );

create policy "reactions_insert_own" on public.message_reactions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "reactions_delete_own" on public.message_reactions
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Hidden messages (delete for self)
create policy "hidden_select_own" on public.message_hidden_for
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "hidden_insert_own" on public.message_hidden_for
  for insert to authenticated with check ((select auth.uid()) = user_id);

-- Blocked Users
create policy "blocked_select_own" on public.blocked_users
  for select to authenticated using ((select auth.uid()) = blocker_id);

create policy "blocked_insert_own" on public.blocked_users
  for insert to authenticated with check ((select auth.uid()) = blocker_id);

create policy "blocked_delete_own" on public.blocked_users
  for delete to authenticated using ((select auth.uid()) = blocker_id);

-- User Reports
create policy "reports_insert_own" on public.user_reports
  for insert to authenticated with check ((select auth.uid()) = reporter_id);

-- Audit Logs (read-only for own actions; inserts via backend service_role)
create policy "audit_logs_select_own" on public.audit_logs
  for select to authenticated using ((select auth.uid()) = actor_id);

-- ----------------------------------------------------------------------------
-- 6. Storage Buckets & Policies
-- ----------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
  ('chat-attachments', 'chat-attachments', false, 10485760, array[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'text/csv',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/zip'
  ])
on conflict (id) do nothing;

create policy "avatars_public_read" on storage.objects
  for select using (bucket_id = 'avatars');

create policy "avatars_auth_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars_auth_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "attachments_auth_read" on storage.objects
  for select to authenticated
  using (bucket_id = 'chat-attachments');

create policy "attachments_auth_insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'chat-attachments');
