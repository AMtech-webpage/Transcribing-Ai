import { ArrowRight, BookOpen, CheckCircle2, FileAudio, Mic, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { motion } from 'motion/react';
import { LandingHeader } from '../components/layout/LandingHeader';
import { ResilientImage } from '../components/ui/ResilientImage';
import { APP_IDENTITY, GROQ_CONFIG, PHASE_ROADMAP } from '../config/whisperx';
import type { AppRoute } from '../types/whisperx';

interface LandingPageProps {
  onNavigate: (route: AppRoute) => void;
}

const CAPABILITIES = [
  {
    index: '01',
    title: 'Background-Resilient Recording',
    description:
      'Capture multi-hour lectures using the browser MediaRecorder API with continuous IndexedDB chunk persistence. Recording continues smoothly on Windows 11 Chrome and Edge while switching tabs or minimizing the browser window.',
    detail: 'IndexedDB local recovery · Timestamp-accurate clock',
    span: 'lg:col-span-2',
    icon: Mic,
  },
  {
    index: '02',
    title: 'Segmented Long-Lecture Pipeline',
    description:
      'Valid audio containers are prepared under Groq’s 25 MB free-tier upload ceiling, processed in order with controlled retries, and stitched back together with preserved segment timestamps.',
    detail: `Groq ${GROQ_CONFIG.preferredModel} · ${GROQ_CONFIG.safeSegmentTargetMb} MB safe segments`,
    span: 'lg:col-span-1',
    icon: FileAudio,
  },
  {
    index: '03',
    title: 'Meaning-Preserving AI Correction',
    description:
      'Gemini cleans spelling, grammar, and punctuation while protecting scientific terms, definitions, and lecturer intent. Inspect Original, AI-Corrected, and Side-by-Side diffs with full manual control.',
    detail: 'Three-view comparison · Uncertain edits flagged',
    span: 'lg:col-span-1',
    icon: SlidersHorizontal,
  },
  {
    index: '04',
    title: 'Transcript-Grounded Study Assistant',
    description:
      'Generate structured lecture summaries, revision sheets, flashcards, and practice questions. Q&A answers cite the active lecture transcript first and explicitly separate external context.',
    detail: 'Summaries · Flashcards · Grounded Q&A',
    span: 'lg:col-span-2',
    icon: BookOpen,
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: '01. Capture or Upload',
    title: 'Record live in class or import existing audio',
    description:
      'Select your microphone, monitor real-time input levels, and persist every chunk locally in IndexedDB so browser interruptions never erase a lecture.',
  },
  {
    step: '02. Transcribe & Correct',
    title: 'Fast Whisper speech-to-text paired with Gemini review',
    description:
      'Secure Supabase Edge Functions dispatch prepared audio segments to Groq Whisper and run contextual grammar and terminology verification through Gemini.',
  },
  {
    step: '03. Revise & Export',
    title: 'Turn verified transcripts into structured study materials',
    description:
      'Search across timestamps, accept or edit suggested corrections, generate flashcards and practice questions, and export clean Markdown, SRT, or plain text.',
  },
] as const;

export function LandingPage({ onNavigate }: LandingPageProps) {
  return (
    <div id="top" className="min-h-screen bg-[#09090F] text-white">
      <LandingHeader onNavigate={onNavigate} />

      <main>
        {/* Hero Section */}
        <section className="border-b border-white/8">
          <div className="mx-auto grid max-w-[1200px] items-stretch gap-10 px-6 py-16 lg:grid-cols-12 lg:py-24">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="flex flex-col justify-center lg:col-span-6"
            >
              <p className="text-xs font-medium tracking-wide text-[#A1A1AA]">
                {APP_IDENTITY.name} · Lecture Transcription & Study Workspace
              </p>

              <h1
                className="mt-4 font-display font-bold tracking-tight text-white"
                style={{
                  fontSize: 'clamp(2.5rem, 4.5vw, 4rem)',
                  lineHeight: 1.06,
                  textWrap: 'balance',
                }}
              >
                Every Word Matters.
              </h1>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-[#A1A1AA]">
                Record long lectures reliably in the background, convert speech to accurate text
                with Groq Whisper, correct technical terminology without altering meaning, and
                build grounded study materials.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('dashboard')}
                  className="inline-flex items-center gap-2.5 rounded-lg bg-[#FF2D55] px-6 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#E02448] whitespace-nowrap cursor-pointer"
                >
                  <span>Open Dashboard</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('record')}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14141D] px-5 py-3 text-sm font-medium text-white transition-colors duration-150 hover:border-white/25 hover:bg-[#191923] whitespace-nowrap cursor-pointer"
                >
                  <span>Inspect Recording Studio</span>
                </button>
              </div>

              <div className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/8 pt-6 text-xs text-[#A1A1AA]">
                <span>Groq whisper-large-v3</span>
                <span aria-hidden="true">·</span>
                <span>Gemini Intelligence Engine</span>
                <span aria-hidden="true">·</span>
                <span>Supabase Auth & RLS</span>
                <span aria-hidden="true">·</span>
                <span>Windows 11 Chrome & Edge</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <div className="relative h-full min-h-[280px] overflow-hidden rounded-xl border border-white/10 bg-[#14141D]">
                <ResilientImage
                  src="/src/assets/images/hero_lecture_acoustic_1795949557488.jpg"
                  alt="Minimalist dark lecture hall desk with studio condenser microphone and workstation"
                  className="h-full w-full object-cover"
                  fallbackTitle="WHISPERX Recording Studio"
                  fallbackSubtitle="Background-resilient lecture capture and transcription workspace."
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090F]/80 via-[#09090F]/15 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 p-5 text-xs text-white/90">
                  <span className="font-medium">Long-form lecture capture architecture</span>
                  <span className="font-mono tabular-nums text-[#A1A1AA]">25 MB safe segment limit</span>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Capabilities Bento Grid */}
        <section id="capabilities" className="border-b border-white/8 bg-[#14141D]/40 py-20">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#FF2D55]">Core Capabilities</p>
              <h2
                className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Engineered for full-length university lectures and technical seminars
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
                Built around real browser audio constraints, free-tier AI quotas, and strict
                academic fidelity.
              </p>
            </div>

            <div className="mt-12 grid gap-6 lg:grid-cols-3">
              {CAPABILITIES.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.index}
                    className={`flex flex-col justify-between rounded-xl border border-white/8 bg-[#191923] p-7 transition-colors duration-150 hover:border-white/15 ${item.span}`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-mono text-xs font-medium tabular-nums text-[#A1A1AA]">
                          {item.index}
                        </span>
                        <Icon className="h-4 w-4 text-[#FF2D55]" aria-hidden="true" />
                      </div>
                      <h3 className="mt-5 font-display text-lg font-semibold text-white">
                        {item.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                        {item.description}
                      </p>
                    </div>

                    <p className="mt-6 border-t border-white/8 pt-4 text-xs text-[#A1A1AA]">
                      {item.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Architecture & Security Split */}
        <section id="architecture" className="border-b border-white/8 py-20">
          <div className="mx-auto grid max-w-[1200px] items-stretch gap-10 px-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="relative h-full min-h-[260px] overflow-hidden rounded-xl border border-white/10 bg-[#14141D]">
                <ResilientImage
                  src="/src/assets/images/studio_audio_hardware_1795949558156.jpg"
                  alt="Matte black audio interface and studio monitor headphones on dark slate"
                  className="h-full w-full object-cover"
                  fallbackTitle="Secure AI Pipeline"
                  fallbackSubtitle="Supabase Edge Functions isolate provider keys from the browser."
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090F]/75 via-transparent to-transparent"
                />
              </div>
            </div>

            <div className="flex flex-col justify-center lg:col-span-7">
              <p className="text-xs font-medium text-[#FF2D55]">Security & Provider Architecture</p>
              <h2
                className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Zero exposed keys, strict Row Level Security, and verified free-tier limits
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
                Every external AI request runs through authenticated Supabase Edge Functions. Your
                Groq and Gemini credentials stay on the server, while PostgreSQL Row Level Security
                isolates every student’s recordings, transcripts, and notes.
              </p>

              <div className="mt-8 grid gap-5 sm:grid-cols-2">
                <div className="border-t border-white/10 pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <ShieldCheck className="h-4 w-4 text-[#FF2D55]" aria-hidden="true" />
                    <span>Edge Function Isolation</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
                    GROQ_API_KEY and GEMINI_API_KEY are read solely inside Edge Functions with
                    bearer JWT verification and ownership checks.
                  </p>
                </div>

                <div className="border-t border-white/10 pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <CheckCircle2 className="h-4 w-4 text-[#FF2D55]" aria-hidden="true" />
                    <span>Valid Segment Sizing</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
                    Respects Groq’s 25 MB free-tier file limit (100 MB developer tier) using valid
                    encoded audio segments rather than blind binary splits.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow & Roadmap */}
        <section id="workflow" className="border-b border-white/8 bg-[#14141D]/40 py-20">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-medium text-[#FF2D55]">End-to-End Workflow</p>
                <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  From lecture hall audio to structured revision
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="inline-flex items-center gap-2 text-sm font-medium text-white hover:text-[#FF2D55] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Enter Workspace</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-12 grid gap-8 md:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => (
                <div key={item.step} className="border-t border-white/12 pt-6">
                  <p className="font-mono text-xs font-medium text-[#FF2D55]">{item.step}</p>
                  <h3 className="mt-3 font-display text-lg font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1AA]">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>

            {/* Progressive Build Transparency */}
            <div className="mt-16 rounded-xl border border-white/8 bg-[#191923] p-6 sm:p-8">
              <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-5 sm:flex-row sm:items-center">
                <div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Progressive Implementation Roadmap
                  </h3>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    Currently delivering Phase 1: project architecture, design system, landing page,
                    dashboard, and workspace navigation.
                  </p>
                </div>
                <span className="font-mono text-xs font-medium text-[#FF2D55] tabular-nums whitespace-nowrap">
                  Phase 1 of 8 Active
                </span>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {PHASE_ROADMAP.map((item) => (
                  <div key={item.phase} className="space-y-1.5 py-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-medium tabular-nums text-white">
                        Phase {item.phase}
                      </span>
                      <span
                        className={
                          item.status === 'active' ? 'text-[#FF2D55] font-medium' : 'text-[#A1A1AA]'
                        }
                      >
                        {item.status === 'active' ? 'Active' : 'Scheduled'}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-white/90">{item.title}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-[#09090F] py-12">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 px-6 sm:flex-row sm:items-center">
          <div>
            <p className="font-display text-base font-bold tracking-tight text-white">WHISPERX</p>
            <p className="mt-1 text-xs text-[#A1A1AA]">
              Every Word Matters. · Built with React, TypeScript, Tailwind CSS & Supabase architecture.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[#A1A1AA]">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => onNavigate('auth')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Authentication
            </button>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Settings
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
