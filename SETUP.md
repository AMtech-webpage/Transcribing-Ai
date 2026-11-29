# WHISPERX — Setup & Architecture Guide

**Tagline:** Every Word Matters.

## Phase 1 Status
Phase 1 establishes the modular React + TypeScript + Tailwind CSS project structure, the obsidian/crimson design system (`#09090F` / `#FF2D55`), Landing Page, Dashboard, Navigation shell across all 10 routes, and the initial Supabase PostgreSQL schema.

## Required Environment Variables

### Client-Side (Browser-Safe)
Configure these in `.env.local` (see `.env.example`):
- `VITE_SUPABASE_URL`: Your Supabase project URL (`https://<project-ref>.supabase.co`).
- `VITE_SUPABASE_ANON_KEY`: Your Supabase public `anon` key. Protected by PostgreSQL Row Level Security (RLS).

### Server-Side / Supabase Edge Function Secrets ONLY
**Never** prefix these with `VITE_` and **never** include them in React components or client bundles:
- `GROQ_API_KEY`: Used exclusively inside Supabase Edge Functions to call `https://api.groq.com/openai/v1/audio/transcriptions` (`whisper-large-v3` / `whisper-large-v3-turbo`).
- `GEMINI_API_KEY`: Used exclusively inside Supabase Edge Functions for transcript correction, summarization, and study assistant Q&A.
- `GEMINI_MODEL`: Configurable model identifier (default placeholder: `gemini-3.5-flash-lite`; verify active availability against official Gemini API documentation when deploying Phase 6).

## Database Migration Setup
Run the SQL migration in `supabase/migrations/0001_initial_schema.sql` using the Supabase SQL Editor or Supabase CLI (`supabase db push`). This provisions:
- `public.profiles` (with automatic `on_auth_user_created` trigger)
- `public.recordings`
- `public.transcripts`
- `public.transcript_segments`
- `public.ai_summaries`
- `public.study_notes`
- Private `lecture-audio` storage bucket and strict `auth.uid()` RLS policies on every table.

## Local Development
```bash
npm install
npm run dev
```
The development server runs on port `3000`.
