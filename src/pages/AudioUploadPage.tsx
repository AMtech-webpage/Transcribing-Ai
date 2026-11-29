import { AlertCircle, CheckCircle2, FileAudio, Upload } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { GROQ_CONFIG } from '../config/whisperx';
import type { AppRoute } from '../types/whisperx';

interface AudioUploadPageProps {
  onNavigate: (route: AppRoute) => void;
}

interface InspectedFile {
  name: string;
  sizeBytes: number;
  mimeType: string;
  requiresSegmentation: boolean;
  isSupportedExtension: boolean;
}

export function AudioUploadPage({ onNavigate }: AudioUploadPageProps) {
  const [selectedFile, setSelectedFile] = useState<InspectedFile | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    setUploadNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const isSupportedExtension = (GROQ_CONFIG.supportedFormats as readonly string[]).includes(ext);
    const requiresSegmentation = file.size > GROQ_CONFIG.freeTierMaxFileBytes;

    setSelectedFile({
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || `audio/${ext || 'unknown'}`,
      requiresSegmentation,
      isSupportedExtension,
    });
  };

  const formatBytes = (bytes: number) => {
    const mb = bytes / (1024 * 1024);
    return `${mb.toFixed(2)} MB`;
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-[#FF2D55]">Audio Ingestion</p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white">
            Upload Lecture Audio
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">
            Validate local audio files and inspect segment sizing before dispatching to Groq
            Whisper.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('record')}
          className="rounded-lg border border-white/12 bg-[#14141D] px-4 py-2 text-xs font-medium text-white hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Go to Recording Studio
        </button>
      </div>

      <div className="rounded-xl border border-white/10 bg-[#191923] p-6 sm:p-8">
        <label
          htmlFor="audio-file-input"
          className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#14141D] px-6 py-12 text-center transition-colors hover:border-[#FF2D55]/60"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#191923]">
            <Upload className="h-5 w-5 text-[#FF2D55]" aria-hidden="true" />
          </div>
          <p className="mt-4 font-display text-base font-semibold text-white">
            Select a lecture audio file to inspect
          </p>
          <p className="mt-1.5 text-xs text-[#A1A1AA]">
            Supported formats: {GROQ_CONFIG.supportedFormats.join(', ').toUpperCase()} · Groq Free
            Tier max 25 MB per segment
          </p>
          <input
            id="audio-file-input"
            type="file"
            accept="audio/*,video/mp4,video/webm"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        {selectedFile && (
          <div className="mt-6 rounded-xl border border-white/8 bg-[#14141D] p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3 min-w-0">
                <FileAudio className="mt-0.5 h-5 w-5 shrink-0 text-[#FF2D55]" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-white">{selectedFile.name}</p>
                  <p className="mt-1 font-mono text-xs tabular-nums text-[#A1A1AA]">
                    {formatBytes(selectedFile.sizeBytes)} · {selectedFile.mimeType}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  setUploadNotice(
                    'Supabase Storage upload and Groq Edge Function transcription are scheduled for Phases 4–5. File validation ran locally without transmitting audio.'
                  )
                }
                className="rounded-lg bg-[#FF2D55] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E02448] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Queue for Transcription
              </button>
            </div>

            <div className="mt-4 grid gap-3 border-t border-white/8 pt-4 text-xs sm:grid-cols-2">
              <div className="flex items-center gap-2">
                {selectedFile.isSupportedExtension ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span className="text-white/90">Supported Groq audio container</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    <span className="text-amber-200">
                      Format requires browser transcoding before Groq upload
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-2">
                {selectedFile.requiresSegmentation ? (
                  <>
                    <AlertCircle className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    <span className="text-amber-200">
                      Exceeds 25 MB free-tier cap — valid audio segmentation required
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    <span className="text-white/90">Fits within single 25 MB Groq request</span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {uploadNotice && (
          <div
            role="status"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-white/10 bg-[#14141D] p-3.5 text-xs leading-relaxed text-[#A1A1AA]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF2D55]" aria-hidden="true" />
            <span>{uploadNotice}</span>
          </div>
        )}
      </div>
    </div>
  );
}
