-- ==============================================================================
-- WHISPERX — Initial PostgreSQL Schema & Row Level Security Policies
-- Migration: 0001_initial_schema.sql
-- Tables: profiles, recordings, transcripts, transcript_segments, ai_summaries, study_notes
-- ==============================================================================

-- Enable UUID generation extension if not already enabled
create extension if not exists "pgcrypto";

-- ------------------------------------------------------------------------------
-- Utility Trigger: Automatically maintain updated_at timestamps
-- ------------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ------------------------------------------------------------------------------
-- 1. PROFILES
-- ------------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  institution text,
  preferred_language text not null default 'en',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.profiles enable row level security;

create policy "Users can view their own profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute procedure public.set_updated_at();

-- Automatically provision a profile row on auth.users signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.email, '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ------------------------------------------------------------------------------
-- 2. RECORDINGS
-- ------------------------------------------------------------------------------
create table if not exists public.recordings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  course_name text,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0),
  mime_type text not null default 'audio/webm',
  storage_path text,
  source_type text not null default 'microphone' check (source_type in ('microphone', 'upload')),
  status text not null default 'idle' check (status in ('idle', 'recording', 'paused', 'interrupted', 'processing', 'completed', 'failed')),
  segment_count integer not null default 0 check (segment_count >= 0),
  error_message text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_recordings_user_id on public.recordings(user_id, created_at desc);

alter table public.recordings enable row level security;

create policy "Users can view their own recordings"
  on public.recordings for select
  using (auth.uid() = user_id);

create policy "Users can insert their own recordings"
  on public.recordings for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own recordings"
  on public.recordings for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own recordings"
  on public.recordings for delete
  using (auth.uid() = user_id);

create trigger trg_recordings_updated_at
  before update on public.recordings
  for each row execute procedure public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 3. TRANSCRIPTS
-- ------------------------------------------------------------------------------
create table if not exists public.transcripts (
  id uuid primary key default gen_random_uuid(),
  recording_id uuid not null references public.recordings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  language text not null default 'en',
  groq_model text not null default 'whisper-large-v3',
  gemini_model text,
  raw_text text not null default '',
  corrected_text text,
  word_count integer not null default 0 check (word_count >= 0),
  is_corrected boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_transcripts_user_id on public.transcripts(user_id, created_at desc);
create index if not exists idx_transcripts_recording_id on public.transcripts(recording_id);

alter table public.transcripts enable row level security;

create policy "Users can view their own transcripts"
  on public.transcripts for select
  using (auth.uid() = user_id);

create policy "Users can insert their own transcripts"
  on public.transcripts for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own transcripts"
  on public.transcripts for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own transcripts"
  on public.transcripts for delete
  using (auth.uid() = user_id);

create trigger trg_transcripts_updated_at
  before update on public.transcripts
  for each row execute procedure public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 4. TRANSCRIPT_SEGMENTS
-- ------------------------------------------------------------------------------
create table if not exists public.transcript_segments (
  id uuid primary key default gen_random_uuid(),
  transcript_id uuid not null references public.transcripts(id) on delete cascade,
  recording_id uuid not null references public.recordings(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  segment_index integer not null check (segment_index >= 0),
  start_seconds numeric(10, 2) not null default 0,
  end_seconds numeric(10, 2) not null default 0,
  speaker_label text,
  original_text text not null default '',
  corrected_text text,
  confidence_flag text default 'high' check (confidence_flag in ('high', 'uncertain')),
  correction_status text not null default 'pending' check (correction_status in ('pending', 'accepted', 'rejected', 'edited')),
  processing_status text not null default 'pending' check (processing_status in ('pending', 'uploading', 'transcribing', 'completed', 'failed')),
  error_message text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (recording_id, segment_index)
);

create index if not exists idx_transcript_segments_transcript_id
  on public.transcript_segments(transcript_id, segment_index asc);

alter table public.transcript_segments enable row level security;

create policy "Users can view their own transcript segments"
  on public.transcript_segments for select
  using (auth.uid() = user_id);

create policy "Users can insert their own transcript segments"
  on public.transcript_segments for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own transcript segments"
  on public.transcript_segments for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own transcript segments"
  on public.transcript_segments for delete
  using (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- 5. AI_SUMMARIES
-- ------------------------------------------------------------------------------
create table if not exists public.ai_summaries (
  id uuid primary key default gen_random_uuid(),
  transcript_id uuid not null references public.transcripts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  summary_text text not null,
  topics jsonb not null default '[]'::jsonb,
  key_concepts jsonb not null default '[]'::jsonb,
  examples jsonb not null default '[]'::jsonb,
  model_used text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_ai_summaries_user_id on public.ai_summaries(user_id, created_at desc);

alter table public.ai_summaries enable row level security;

create policy "Users can view their own AI summaries"
  on public.ai_summaries for select
  using (auth.uid() = user_id);

create policy "Users can insert their own AI summaries"
  on public.ai_summaries for insert
  with check (auth.uid() = user_id);

create policy "Users can delete their own AI summaries"
  on public.ai_summaries for delete
  using (auth.uid() = user_id);

-- ------------------------------------------------------------------------------
-- 6. STUDY_NOTES
-- ------------------------------------------------------------------------------
create table if not exists public.study_notes (
  id uuid primary key default gen_random_uuid(),
  transcript_id uuid not null references public.transcripts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  note_type text not null check (note_type in ('detailed_notes', 'flashcards', 'practice_questions', 'revision_sheet')),
  title text not null,
  content_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_study_notes_user_id on public.study_notes(user_id, created_at desc);

alter table public.study_notes enable row level security;

create policy "Users can view their own study notes"
  on public.study_notes for select
  using (auth.uid() = user_id);

create policy "Users can insert their own study notes"
  on public.study_notes for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own study notes"
  on public.study_notes for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own study notes"
  on public.study_notes for delete
  using (auth.uid() = user_id);

create trigger trg_study_notes_updated_at
  before update on public.study_notes
  for each row execute procedure public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 7. PRIVATE STORAGE BUCKET FOR LECTURE AUDIO (Optional persistence)
-- ------------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('lecture-audio', 'lecture-audio', false)
on conflict (id) do nothing;

create policy "Users can upload their own lecture audio"
  on storage.objects for insert
  with check (
    bucket_id = 'lecture-audio'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can read their own lecture audio"
  on storage.objects for select
  using (
    bucket_id = 'lecture-audio'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can delete their own lecture audio"
  on storage.objects for delete
  using (
    bucket_id = 'lecture-audio'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
