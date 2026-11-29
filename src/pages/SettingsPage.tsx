import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Save,
  Server,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { DEFAULT_SETTINGS } from '../config/whisperx';
import { checkGeminiEdgeHealth } from '../services/whisperxApi';
import type { WhisperXSettings } from '../types/whisperx';

interface SettingsPageProps {
  settings: WhisperXSettings;
  onSaveSettings: (next: WhisperXSettings) => void;
}

export function SettingsPage({ settings, onSaveSettings }: SettingsPageProps) {
  const [draft, setDraft] = useState<WhisperXSettings>(settings);
  const [showLiveCostWarning, setShowLiveCostWarning] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthError, setHealthError] = useState<string | null>(null);
  const [healthResult, setHealthResult] = useState<{
    ok: boolean;
    geminiApiKeyConfigured: boolean;
    deepgramApiKeyConfigured: boolean;
    transcriptionModel: string;
    intelligenceModel: string;
  } | null>(null);

  useEffect(() => {
    if (!showLiveCostWarning) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowLiveCostWarning(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showLiveCostWarning]);

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    onSaveSettings(draft);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  const handleReset = () => {
    setDraft(DEFAULT_SETTINGS);
    onSaveSettings(DEFAULT_SETTINGS);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  const handleCheckEdgeHealth = async () => {
    setCheckingHealth(true);
    setHealthError(null);
    try {
      const res = await checkGeminiEdgeHealth();
      setHealthResult(res);
    } catch (err) {
      setHealthResult(null);
      setHealthError(
        err instanceof Error
          ? err.message
          : 'Unable to reach Supabase Edge Functions. Confirm they are deployed.'
      );
    } finally {
      setCheckingHealth(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-white/8 pb-6">
        <p className="text-xs font-medium text-[#FF2D55]">Preferences</p>
        <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-[#A1A1AA]">
          Customise your transcription defaults, export format, and recording safeguards.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 space-y-6">
          <div className="border-b border-white/8 pb-4">
            <h2 className="font-display text-base font-semibold text-white">
              Transcription & Export Defaults
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Choose your preferred language and default download format
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label htmlFor="default-language" className="block text-xs font-medium text-white">
                Primary Lecture Language
              </label>
              <select
                id="default-language"
                value={draft.defaultLanguage}
                onChange={(e) => setDraft({ ...draft, defaultLanguage: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white focus:border-[#FF2D55] focus:outline-none"
              >
                <option value="en">English</option>
                <option value="es">Spanish</option>
                <option value="fr">French</option>
                <option value="de">German</option>
                <option value="pt">Portuguese</option>
                <option value="auto">Auto-detect</option>
              </select>
            </div>

            <div>
              <label htmlFor="export-format" className="block text-xs font-medium text-white">
                Default Export Format
              </label>
              <select
                id="export-format"
                value={draft.exportFormat}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    exportFormat: e.target.value as WhisperXSettings['exportFormat'],
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white focus:border-[#FF2D55] focus:outline-none"
              >
                <option value="pdf">PDF Document (.pdf)</option>
                <option value="docx">Word Document (.docx)</option>
                <option value="txt">Plain Text (.txt)</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 border-t border-white/8 pt-5">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-white">
                  Automatically proofread transcripts after transcription
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Fixes grammar and punctuation while keeping technical terminology intact.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.autoCorrectAfterTranscription}
                onChange={(e) =>
                  setDraft({ ...draft, autoCorrectAfterTranscription: e.target.checked })
                }
                className="h-4 w-4 accent-[#FF2D55]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-white">
                  Warn before closing tab during an active recording
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Helps prevent accidental interruption while capturing a lecture.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.warnOnTabCloseWhileRecording}
                onChange={(e) =>
                  setDraft({ ...draft, warnOnTabCloseWhileRecording: e.target.checked })
                }
                className="h-4 w-4 accent-[#FF2D55]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-white">
                  Enable live transcription during recording
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Streams speech phrases while recording. Keep disabled to transcribe the full
                  recording once stopped.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.enableLiveTranscription}
                onChange={(e) => {
                  if (e.target.checked) {
                    setShowLiveCostWarning(true);
                  } else {
                    setDraft({ ...draft, enableLiveTranscription: false });
                  }
                }}
                className="h-4 w-4 accent-[#FF2D55]"
              />
            </label>
          </div>
        </div>

        {savedBanner && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Preferences saved for this session.</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Save Preferences</span>
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-white/8 bg-[#191923] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Server AI Configuration
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              AI credentials and model identifiers are managed securely via Supabase Edge Function
              secrets and are never stored in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCheckEdgeHealth}
            disabled={checkingHealth}
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2 text-xs font-medium text-white hover:border-white/25 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {checkingHealth ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Server className="h-3.5 w-3.5 text-[#FF2D55]" aria-hidden="true" />
            )}
            <span>{checkingHealth ? 'Checking...' : 'Verify Edge Function'}</span>
          </button>
        </div>

        {healthError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#FF2D55]/30 bg-[#FF2D55]/10 px-4 py-3 text-xs text-[#FFB3C1]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{healthError}</span>
          </div>
        )}

        {healthResult && (
          <div className="grid gap-3 rounded-lg border border-white/8 bg-[#14141D] p-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div>
              <p className="text-[#A1A1AA]">Deepgram Secret (Audio)</p>
              <p
                className={`mt-1 font-medium ${
                  healthResult.deepgramApiKeyConfigured ? 'text-emerald-300' : 'text-[#FFB3C1]'
                }`}
              >
                {healthResult.deepgramApiKeyConfigured
                  ? 'Configured on Server'
                  : 'Missing DEEPGRAM_API_KEY'}
              </p>
            </div>
            <div>
              <p className="text-[#A1A1AA]">Gemini Secret (Intelligence)</p>
              <p
                className={`mt-1 font-medium ${
                  healthResult.geminiApiKeyConfigured ? 'text-emerald-300' : 'text-[#FFB3C1]'
                }`}
              >
                {healthResult.geminiApiKeyConfigured
                  ? 'Configured on Server'
                  : 'Missing GEMINI_API_KEY'}
              </p>
            </div>
            <div>
              <p className="text-[#A1A1AA]">Transcription Model</p>
              <p className="mt-1 font-mono text-white">{healthResult.transcriptionModel}</p>
            </div>
            <div>
              <p className="text-[#A1A1AA]">Intelligence Model</p>
              <p className="mt-1 font-mono text-white">{healthResult.intelligenceModel}</p>
            </div>
          </div>
        )}
      </div>

      {showLiveCostWarning && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowLiveCostWarning(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="live-cost-warning-title"
            aria-describedby="live-cost-warning-desc"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-amber-500/35 bg-[#191923] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10">
                <AlertTriangle className="h-5 w-5 text-amber-400" aria-hidden="true" />
              </div>
              <div>
                <h3
                  id="live-cost-warning-title"
                  className="font-display text-base font-semibold text-white"
                >
                  Live Audio Streaming Cost Warning
                </h3>
                <p
                  id="live-cost-warning-desc"
                  className="mt-1.5 text-xs leading-relaxed text-[#A1A1AA]"
                >
                  Enabling live transcription continuously streams detected speech phrases to the
                  transcription API while you record. This consumes significantly more API credits,
                  rate quota, and network bandwidth than transcribing the complete lecture once after
                  stopping.
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-white/8 bg-[#14141D] p-3 text-[11px] leading-relaxed text-[#A1A1AA]">
              For long lectures or conserving free-tier API usage, keep this disabled and transcribe
              after stopping the recording.
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowLiveCostWarning(false)}
                className="rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
              >
                Keep Disabled
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraft({ ...draft, enableLiveTranscription: true });
                  setShowLiveCostWarning(false);
                }}
                className="rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer"
              >
                Enable Live Transcription
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
