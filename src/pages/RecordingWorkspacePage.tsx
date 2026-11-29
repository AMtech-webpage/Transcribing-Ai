import { AlertCircle, Mic, Pause, Play, Save, Square, Volume2 } from 'lucide-react';
import { useState } from 'react';
import type { AppRoute } from '../types/whisperx';

interface RecordingWorkspacePageProps {
  onNavigate: (route: AppRoute) => void;
}

export function RecordingWorkspacePage({ onNavigate }: RecordingWorkspacePageProps) {
  const [lectureTitle, setLectureTitle] = useState('');
  const [courseName, setCourseName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const handleControlClick = (actionLabel: string) => {
    setNotice(
      `${actionLabel} will activate once live microphone recording is enabled in the upcoming recording engine update.`
    );
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Recording Studio</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            Record Lecture
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Capture clear lecture audio directly from your microphone while taking notes across tabs
            or desktop applications.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('upload')}
          className="rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Upload Audio Instead
        </button>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#191923] p-6 sm:p-8">
        <div className="grid gap-4 border-b border-white/8 pb-6 sm:grid-cols-2">
          <div>
            <label htmlFor="lecture-title" className="block text-xs font-medium text-white">
              Lecture Title
            </label>
            <input
              id="lecture-title"
              type="text"
              value={lectureTitle}
              onChange={(e) => setLectureTitle(e.target.value)}
              placeholder="e.g., Lecture 04 — Cellular Respiration & ATP Synthesis"
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="course-name" className="block text-xs font-medium text-white">
              Course or Subject
            </label>
            <input
              id="course-name"
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="e.g., BIO 204"
              className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-sm text-white placeholder-[#A1A1AA]/50 focus:border-[#FF2D55] focus:outline-none"
            />
          </div>
        </div>

        <div className="py-10 text-center">
          <p className="text-xs font-medium text-[#A1A1AA]">Status: Ready</p>
          <div className="mt-4 font-mono text-5xl font-semibold tracking-tight tabular-nums text-white sm:text-6xl">
            00:00:00
          </div>

          <div
            aria-label="Audio waveform visualizer"
            className="mx-auto mt-8 flex h-28 max-w-3xl items-center justify-center gap-1.5 rounded-xl border border-white/8 bg-[#14141D] px-6"
          >
            {Array.from({ length: 44 }).map((_, index) => {
              const barHeight = 14 + Math.round(Math.abs(Math.sin(index * 0.45)) * 22);
              return (
                <div
                  key={index}
                  style={{ height: `${barHeight}px` }}
                  className="w-1 rounded-full bg-white/15"
                />
              );
            })}
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-6 border-t border-white/8 pt-6 lg:flex-row">
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center lg:w-auto">
            <div className="flex items-center gap-2.5">
              <label
                htmlFor="mic-select"
                className="text-xs font-medium text-[#A1A1AA] whitespace-nowrap"
              >
                Microphone:
              </label>
              <select
                id="mic-select"
                defaultValue="default"
                className="rounded-lg border border-white/10 bg-[#14141D] px-3 py-2 text-xs text-white focus:border-[#FF2D55] focus:outline-none"
              >
                <option value="default">Default System Microphone</option>
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
              <Volume2 className="h-4 w-4 text-[#A1A1AA]" aria-hidden="true" />
              <span>Input Level:</span>
              <div className="h-2 w-24 overflow-hidden rounded-full bg-[#14141D]">
                <div className="h-full w-0 bg-[#FF2D55]" />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => handleControlClick('Start Recording')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#FF2D55] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors cursor-pointer"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>Start</span>
            </button>

            <button
              type="button"
              onClick={() => handleControlClick('Pause Recording')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
            >
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pause</span>
            </button>

            <button
              type="button"
              onClick={() => handleControlClick('Resume Recording')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Resume</span>
            </button>

            <button
              type="button"
              onClick={() => handleControlClick('Stop Recording')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stop</span>
            </button>

            <button
              type="button"
              onClick={() => handleControlClick('Save Recording')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#14141D] px-3.5 py-2.5 text-xs font-medium text-white hover:border-white/25 transition-colors cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className="mt-6 flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#14141D] p-3.5 text-xs leading-relaxed text-[#A1A1AA]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2D55]" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-white/8 bg-[#14141D] p-6">
          <h2 className="font-display text-sm font-semibold text-white">
            Background Recording Support
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
            Keep your browser open on Windows 11 (Chrome or Microsoft Edge) while switching tabs,
            minimising the window, or taking notes in another application. Recording stops if the
            browser closes or your laptop sleeps.
          </p>
        </div>

        <div className="rounded-xl border border-white/8 bg-[#14141D] p-6">
          <h2 className="font-display text-sm font-semibold text-white">Local Backup Protection</h2>
          <p className="mt-2 text-xs leading-relaxed text-[#A1A1AA]">
            Audio segments are saved locally on your device during capture so unfinished recordings
            can be recovered if your session is interrupted.
          </p>
        </div>
      </div>
    </div>
  );
}
