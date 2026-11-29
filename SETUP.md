# WHISPERX — Setup & Supabase URL Configuration Guide

**Tagline:** Every Word Matters.

## 1. Required Environment Variables

### Client-Side (Browser-Safe)
Configure these in `.env.local` or your hosting environment:
- `VITE_SUPABASE_URL`: Your Supabase project URL (`https://<project-ref>.supabase.co`).
- `VITE_SUPABASE_PUBLISHABLE_KEY`: Your Supabase public publishable key (`sb_publishable_...`). Never place `sb_secret_...` or service-role keys in `VITE_` variables.
- `VITE_APP_URL` *(optional)*: Canonical origin for auth email redirects if different from `window.location.origin`.

### Server-Side / Supabase Edge Function Secrets ONLY
Never prefix these with `VITE_` or expose them in browser JavaScript:
- `GEMINI_API_KEY`: Single Google Gemini API key stored exclusively as a Supabase Edge Function secret.
- `GEMINI_TRANSCRIPTION_MODEL`: Configurable Gemini audio-capable model (e.g., `gemini-3.5-transcribe`).
- `GEMINI_INTELLIGENCE_MODEL`: Configurable Gemini text model for transcript correction, summaries, study notes, and Q&A (e.g., `gemini-4-hydrogen`).

## 2. Supabase URL Configuration (Fixes Confirmation & Password Reset Redirects)

By default, new Supabase projects set **Site URL** to `http://localhost:3000`. If your live application URL is not whitelisted in Supabase, Supabase rejects `emailRedirectTo` and redirects confirmation links back to `localhost`.

Configure the following in your **Supabase Dashboard -> Authentication -> URL Configuration**:

1. **Site URL**:
   Set this to your primary deployed application URL (for example, `https://ais-dev-aj2yufsdpnrhjwsgeiuhmr-85864015996.europe-west3.run.app` or your custom production domain).
2. **Redirect URLs** (click **Add URL** for each environment):
   - `https://ais-dev-aj2yufsdpnrhjwsgeiuhmr-85864015996.europe-west3.run.app/auth/callback`
   - `https://ais-pre-aj2yufsdpnrhjwsgeiuhmr-85864015996.europe-west3.run.app/auth/callback`
   - `https://your-production-domain.com/auth/callback`
   - If you also test locally, add `http://localhost:3000/auth/callback` strictly as a secondary Redirect URL (not as the primary Site URL).
3. **Email Provider**:
   Under **Authentication -> Providers -> Email**, keep **Confirm email** enabled.

## 3. Database Migration Setup
Run `supabase/migrations/0001_initial_schema.sql` in the Supabase SQL Editor or via `supabase db push`.

## 4. Deploy Supabase Edge Functions & Configure Secrets
All Gemini requests run exclusively through Supabase Edge Functions (`transcribe-audio` and `gemini-intelligence`). Never place `GEMINI_API_KEY` in `.env.local` or `VITE_*` variables.

1. Set your server-side secrets on your Supabase project:
```bash
supabase secrets set \
  GEMINI_API_KEY="YOUR_GOOGLE_GEMINI_API_KEY" \
  GEMINI_TRANSCRIPTION_MODEL="gemini-3.5-transcribe" \
  GEMINI_INTELLIGENCE_MODEL="gemini-4-hydrogen"
```

2. Deploy both Edge Functions:
```bash
supabase functions deploy transcribe-audio
supabase functions deploy gemini-intelligence
```

## 5. Local Development
```bash
npm install
npm run dev
```
The development server runs on port `3000`.
