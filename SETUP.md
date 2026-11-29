# WHISPERX — Setup & Architecture Guide

**Tagline:** Every Word Matters.

## Environment Variables

### Client-Side (Browser-Safe)
Configure these in `.env.local` or your hosting environment:
- `VITE_SUPABASE_URL`: Your Supabase project URL (`https://<project-ref>.supabase.co`).
- `VITE_SUPABASE_ANON_KEY`: Your Supabase public `anon` key.

### Server-Side / Supabase Edge Function Secrets ONLY
Never prefix these with `VITE_` or expose them in browser JavaScript:
- `GEMINI_API_KEY`: Google Gemini API key stored as a Supabase Edge Function secret.
- `GEMINI_TRANSCRIPTION_MODEL`: Configurable Gemini audio-capable transcription model (e.g., `gemini-3.5-transcribe`).
- `GEMINI_INTELLIGENCE_MODEL`: Configurable Gemini text model for correction, summaries, and Q&A (e.g., `gemini-4-hydrogen`).

## Supabase Setup
1. Enable Email/Password authentication in Supabase Auth and configure your Site URL and Redirect URLs (`http://localhost:3000` and your production URL) for email verification and password reset links.
2. Apply `supabase/migrations/0001_initial_schema.sql` in the Supabase SQL Editor or via `supabase db push`.

## Local Development
```bash
npm install
npm run dev
```
The development server runs on port `3000`.
