-- ==============================================================================
-- WHISPERX — Nigerian English Accuracy, Course Vocabulary & Transcript Review
-- Migration: 0002_vocabulary_and_review.sql
-- ==============================================================================

-- 1. Course-scoped custom vocabulary for Deepgram Nova-3 keyterm prompting & Gemini correction
create table if not exists public.course_vocabularies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_name text not null,
  course_name_key text generated always as (lower(trim(course_name))) stored,
  lecturer_names text[] not null default '{}',
  terms text[] not null default '{}',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, course_name_key)
);

create index if not exists idx_course_vocabularies_user_id
  on public.course_vocabularies(user_id, updated_at desc);

alter table public.course_vocabularies enable row level security;

create policy "Users can view their own course vocabularies"
  on public.course_vocabularies for select
  using (auth.uid() = user_id);

create policy "Users can insert their own course vocabularies"
  on public.course_vocabularies for insert
  with check (auth.uid() = user_id);

create policy "Users can update their own course vocabularies"
  on public.course_vocabularies for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete their own course vocabularies"
  on public.course_vocabularies for delete
  using (auth.uid() = user_id);

drop trigger if exists trg_course_vocabularies_updated_at on public.course_vocabularies;
create trigger trg_course_vocabularies_updated_at
  before update on public.course_vocabularies
  for each row execute procedure public.set_updated_at();

-- 2. Store word-level timestamps and confidence scores on transcript segments for review & replay
alter table public.transcript_segments
  add column if not exists word_timings jsonb not null default '[]'::jsonb;

-- 3. Store flagged uncertain corrections from Gemini for persistent review
alter table public.transcripts
  add column if not exists uncertain_spans jsonb not null default '[]'::jsonb;
