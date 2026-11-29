import { CheckCircle2, RotateCcw, Save } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { DEFAULT_SETTINGS, GROQ_CONFIG } from '../config/whisperx';
import type { WhisperXSettings } from '../types/whisperx';

interface SettingsPageProps {
  settings: WhisperXSettings;
  onSaveSettings: (next: WhisperXSettings) => void;
}

export function SettingsPage({ settings, onSaveSettings }: SettingsPageProps) {
  const [draft, setDraft] = useState<WhisperXSettings>(settings);
  const [savedBanner, setSavedBanner] = useState(false);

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

  return (
    <div className="space-y-8">
      <div className="border-b border-white/8 pb-6">
        <p className="text-xs font-medium text-[#FF2D55]">Workspace Configuration</p>
        <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-[#A1A1AA]">
          Configure transcription models, safe segment thresholds, and recording behavior. API
          secrets remain strictly on Supabase Edge Functions.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="rounded-xl border border-white/8 bg-[#191923] p-6 space-y-6">
          <div className="border-b border-white/8 pb-4">
            <h2 className="font-display text-base font-semibold text-white">
              AI Pipeline Preferences
            </h2>
            <p className="mt-0.5 text-xs text-[#A1A1AA]">
              Model identifiers passed to secure Supabase Edge Functions
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <label htmlFor="groq-model" className="block text-xs font-medium text-white">
                Groq Transcription Model
              </label>
              <select
                id="groq-model"
                value={draft.groqModel}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    groqModel: e.target.value as WhisperXSettings['groqModel'],
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white focus:border-[#FF2D55] focus:outline-none"
              >
                <option value={GROQ_CONFIG.preferredModel}>
                  whisper-large-v3 (Highest accuracy)
                </option>
                <option value={GROQ_CONFIG.fastModel}>
                  whisper-large-v3-turbo (Faster throughput)
                </option>
              </select>
            </div>

            <div>
              <label htmlFor="gemini-model" className="block text-xs font-medium text-white">
                Configurable Gemini Model Identifier
              </label>
              <input
                id="gemini-model"
                type="text"
                value={draft.geminiModel}
                onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 font-mono text-sm text-white focus:border-[#FF2D55] focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-[#A1A1AA]">
                Verified against official Gemini API availability during Phase 6 deployment.
              </p>
            </div>

            <div>
              <label htmlFor="segment-size" className="block text-xs font-medium text-white">
                Max Audio Segment Target (MB)
              </label>
              <input
                id="segment-size"
                type="number"
                min={5}
                max={24}
                value={draft.maxSegmentSizeMb}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    maxSegmentSizeMb: Math.min(24, Math.max(5, Number(e.target.value) || 20)),
                  })
                }
                className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 font-mono text-sm tabular-nums text-white focus:border-[#FF2D55] focus:outline-none"
              />
              <p className="mt-1.5 text-[11px] text-[#A1A1AA]">
                Capped at 24 MB to stay safely under Groq’s 25 MB free-tier upload limit.
              </p>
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
                <option value="md">Markdown (.md)</option>
                <option value="txt">Plain Text (.txt)</option>
                <option value="srt">SubRip Subtitles (.srt)</option>
                <option value="json">Structured JSON (.json)</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 border-t border-white/8 pt-5">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-white">
                  Run Gemini contextual correction automatically
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Automatically refine grammar and preserve technical terminology after Whisper
                  completes.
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
                  Warn before closing tab during active recording
                </p>
                <p className="text-[11px] text-[#A1A1AA]">
                  Protects active lecture capture against accidental browser tab closure.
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
          </div>
        </div>

        {savedBanner && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Workspace preferences saved for this session.</span>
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
    </div>
  );
}
