-- ============================================================================
-- Migration 005: Last Seen Timestamp for Offline Presence & Audio Attachments
-- ============================================================================

alter table public.profiles
  add column if not exists last_seen_at timestamptz default now();

-- Allow images, documents, and audio/voice notes in chat-attachments
update storage.buckets
set allowed_mime_types = null
where id = 'chat-attachments';
