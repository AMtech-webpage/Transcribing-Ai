import { ArrowRight, BookOpen, CheckCircle2, FileText, Mic, ShieldCheck, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
import { LandingHeader } from '../components/layout/LandingHeader';
import { ResilientImage } from '../components/ui/ResilientImage';
import { APP_IDENTITY } from '../config/whisperx';
import type { AppRoute } from '../types/whisperx';

interface LandingPageProps {
  isAuthenticated: boolean;
  onNavigate: (route: AppRoute) => void;
}

const CAPABILITIES = [
  {
    index: '01',
    title: 'Long-Lecture Recording',
    description:
      'Capture full classes, seminars, and meetings right from your browser. Keep taking notes in another tab or window while your lecture records smoothly.',
    detail: 'Microphone selection · Live audio waveform · Local recovery',
    span: 'lg:col-span-2',
    icon: Mic,
  },
  {
    index: '02',
    title: 'Accurate Speech to Text',
    description:
      'Turn live recordings or uploaded audio files into clean, searchable lecture transcripts with preserved timestamps.',
    detail: 'Recorded & uploaded audio · Timestamped segments',
    span: 'lg:col-span-1',
    icon: FileText,
  },
  {
    index: '03',
    title: 'Smart Proofreading',
    description:
      'Automatically fix spelling, grammar, and punctuation while protecting technical terms, course names, and the lecturer’s original meaning.',
    detail: 'Side-by-side comparison · Full editing control',
    span: 'lg:col-span-1',
    icon: Sparkles,
  },
  {
    index: '04',
    title: 'Organised Study Materials',
    description:
      'Distill dense lectures into concise summaries, key definitions, structured revision notes, and practice questions grounded in what was actually taught.',
    detail: 'Lecture summaries · Key definitions · Practice Q&A',
    span: 'lg:col-span-2',
    icon: BookOpen,
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: '01. Record or Upload',
    title: 'Capture every moment of the lecture',
    description:
      'Start a live microphone session from your laptop or upload an existing lecture recording from your device.',
  },
  {
    step: '02. Transcribe & Refine',
    title: 'Review clean, accurate transcripts',
    description:
      'Convert spoken explanations into readable text, refine punctuation and terminology, and export in TXT, PDF, or DOCX.',
  },
  {
    step: '03. Revise with AI',
    title: 'Turn transcripts into active study guides',
    description:
      'Generate clear lecture summaries, extract key definitions, and ask questions directly about the material covered in class.',
  },
] as const;

export function LandingPage({ isAuthenticated, onNavigate }: LandingPageProps) {
  return (
    <div id="top" className="min-h-screen bg-[#09090F] text-white">
      <LandingHeader isAuthenticated={isAuthenticated} onNavigate={onNavigate} />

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
                {APP_IDENTITY.name}
              </p>

              <h1
                className="mt-4 font-display font-bold tracking-tight text-white"
                style={{
                  fontSize: 'clamp(2.5rem, 4.5vw, 4rem)',
                  lineHeight: 1.06,
                  textWrap: 'balance',
                }}
              >
                {APP_IDENTITY.tagline}
              </h1>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-[#A1A1AA]">
                {APP_IDENTITY.description}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate(isAuthenticated ? 'dashboard' : 'signup')}
                  className="inline-flex items-center gap-2.5 rounded-lg bg-[#FF2D55] px-6 py-3 text-sm font-semibold text-white transition-colors duration-150 hover:bg-[#E02448] whitespace-nowrap cursor-pointer"
                >
                  <span>{isAuthenticated ? 'Open Dashboard' : 'Start Free Account'}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate(isAuthenticated ? 'record' : 'login')}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-[#14141D] px-5 py-3 text-sm font-medium text-white transition-colors duration-150 hover:border-white/25 hover:bg-[#191923] whitespace-nowrap cursor-pointer"
                >
                  <span>{isAuthenticated ? 'Open Recording Studio' : 'Sign In'}</span>
                </button>
              </div>

              <div className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-white/8 pt-6 text-xs text-[#A1A1AA]">
                <span>Live lecture recording</span>
                <span aria-hidden="true">·</span>
                <span>Intelligent correction</span>
                <span aria-hidden="true">·</span>
                <span>Summaries & revision notes</span>
                <span aria-hidden="true">·</span>
                <span>Private workspace</span>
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
                  alt="Quiet lecture hall studio desk with condenser microphone"
                  className="h-full w-full object-cover"
                  fallbackTitle="WHISPERX"
                  fallbackSubtitle="Every Word Matters."
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090F]/80 via-[#09090F]/15 to-transparent"
                />
                <div className="preserve-dark absolute inset-x-0 bottom-0 flex items-center justify-between gap-4 p-5 text-xs text-white/90">
                  <span className="font-medium">Built for students, lecturers, and researchers</span>
                  <span className="text-[#A1A1AA]">Distraction-free focus studio</span>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Capabilities Bento Grid */}
        <section id="capabilities" className="border-b border-white/8 bg-[#14141D]/40 py-20">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-[#FF2D55]">Why WHISPERX</p>
              <h2
                className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Everything you need from the first spoken word to exam day
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
                Designed to keep pace with fast-moving lectures without losing nuance, definitions,
                or context.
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

        {/* Focused Study Workspace Split */}
        <section id="study-workspace" className="border-b border-white/8 py-20">
          <div className="mx-auto grid max-w-[1200px] items-stretch gap-10 px-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="relative h-full min-h-[260px] overflow-hidden rounded-xl border border-white/10 bg-[#14141D]">
                <ResilientImage
                  src="/src/assets/images/studio_audio_hardware_1795949558156.jpg"
                  alt="Matte black audio interface and studio headphones on dark slate"
                  className="h-full w-full object-cover"
                  fallbackTitle="Focused Study Environment"
                  fallbackSubtitle="Organised recordings, transcripts, and revision notes in one private workspace."
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#09090F]/75 via-transparent to-transparent"
                />
              </div>
            </div>

            <div className="flex flex-col justify-center lg:col-span-7">
              <p className="text-xs font-medium text-[#FF2D55]">Built for Real Classrooms</p>
              <h2
                className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl"
                style={{ textWrap: 'balance' }}
              >
                Focus on the discussion while WHISPERX preserves the details
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#A1A1AA]">
                Instead of scrambling to type every sentence during class, record the lecture in
                full, review clean transcripts at your own pace, and keep every course organised in
                your private library.
              </p>

              <div className="mt-8 grid gap-5 sm:grid-cols-2">
                <div className="border-t border-white/10 pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <ShieldCheck className="h-4 w-4 text-[#FF2D55]" aria-hidden="true" />
                    <span>Private Personal Library</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
                    Your recordings, transcripts, and study notes belong solely to your account and
                    stay organised across devices.
                  </p>
                </div>

                <div className="border-t border-white/10 pt-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <CheckCircle2 className="h-4 w-4 text-[#FF2D55]" aria-hidden="true" />
                    <span>Original Meaning Protected</span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
                    AI proofreading fixes grammar and punctuation while keeping scientific terms
                    and definitions intact.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-b border-white/8 bg-[#14141D]/40 py-20">
          <div className="mx-auto max-w-[1200px] px-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-medium text-[#FF2D55]">How It Works</p>
                <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  From spoken lecture to exam-ready notes in three steps
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(isAuthenticated ? 'dashboard' : 'signup')}
                className="inline-flex items-center gap-2 text-sm font-medium text-white hover:text-[#FF2D55] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{isAuthenticated ? 'Go to Dashboard' : 'Create Account'}</span>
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
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-[#09090F] py-12">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-6 px-6 sm:flex-row sm:items-center">
          <div>
            <p className="font-display text-base font-bold tracking-tight text-white">
              {APP_IDENTITY.name}
            </p>
            <p className="mt-1 text-xs text-[#A1A1AA]">{APP_IDENTITY.tagline}</p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-[#A1A1AA]">
            <button
              type="button"
              onClick={() => onNavigate(isAuthenticated ? 'dashboard' : 'login')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              {isAuthenticated ? 'Dashboard' : 'Sign In'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate(isAuthenticated ? 'record' : 'signup')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              {isAuthenticated ? 'Recording Studio' : 'Create Account'}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
