export interface PreparedAudioSegment {
  segmentIndex: number;
  startSeconds: number;
  endSeconds: number;
  mimeType: string;
  blob: Blob;
  base64: string;
}

const DIRECT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024; // 10 MB direct pass-through for non-WebM formats
const TARGET_WAV_SEGMENT_SECONDS = 300; // 5 minutes per 16kHz mono WAV (~9.6 MB raw)

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to read audio data.'));
        return;
      }
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to encode audio segment.'));
    reader.readAsDataURL(blob);
  });
}

function normalizePeakGain(samples: Float32Array): { normalized: Float32Array; maxPeak: number } {
  let maxPeak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > maxPeak) maxPeak = abs;
  }

  // Only gently boost quiet recordings so whisper/distant mics remain audible without clipping
  if (maxPeak > 0.0005 && maxPeak < 0.18) {
    const gain = Math.min(8, 0.45 / maxPeak);
    const out = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      out[i] = Math.max(-1, Math.min(1, samples[i] * gain));
    }
    return { normalized: out, maxPeak };
  }

  return { normalized: samples, maxPeak };
}

export function encodeWavFromFloat32(samples: Float32Array, sampleRate = 16000): Blob {
  const { normalized } = normalizePeakGain(samples);
  const numSamples = normalized.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, normalized[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function downsampleTo16kHzMono(audioBuffer: AudioBuffer): {
  samples: Float32Array;
  sampleRate: number;
} {
  const targetSampleRate = 16000;
  const duration = audioBuffer.duration;
  const length = Math.max(1, Math.ceil(duration * targetSampleRate));
  const output = new Float32Array(length);
  const numChannels = audioBuffer.numberOfChannels;
  const sourceRate = audioBuffer.sampleRate;
  const ratio = sourceRate / targetSampleRate;

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channelData.push(audioBuffer.getChannelData(ch));
  }

  for (let i = 0; i < length; i++) {
    const srcPos = i * ratio;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(audioBuffer.length - 1, idx0 + 1);
    const frac = srcPos - idx0;

    let mixed = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const s0 = channelData[ch][idx0] ?? 0;
      const s1 = channelData[ch][idx1] ?? s0;
      mixed += s0 + (s1 - s0) * frac;
    }
    output[i] = mixed / numChannels;
  }

  return { samples: output, sampleRate: targetSampleRate };
}

export function downsampleBufferTo16kHz(
  input: Float32Array,
  sourceRate: number
): Float32Array {
  const targetRate = 16000;
  if (sourceRate === targetRate) {
    return new Float32Array(input);
  }
  const ratio = sourceRate / targetRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcPos = i * ratio;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(input.length - 1, idx0 + 1);
    const frac = srcPos - idx0;
    output[i] = input[idx0] + (input[idx1] - input[idx0]) * frac;
  }

  return output;
}

export async function prepareAudioSegmentsForGemini(
  audioBlob: Blob,
  durationSecondsHint = 0
): Promise<PreparedAudioSegment[]> {
  const normalizedMime = (audioBlob.type || 'audio/webm').split(';')[0].trim().toLowerCase();
  const isBrowserContainer =
    normalizedMime === 'audio/webm' ||
    normalizedMime === 'audio/ogg' ||
    normalizedMime === 'video/webm';

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  // Convert browser MediaRecorder containers (webm/ogg) or large files into clean 16kHz mono WAV
  // so Gemini always receives valid RIFF/WAV PCM headers with proper duration and gain.
  if (AudioCtx && (isBrowserContainer || audioBlob.size > DIRECT_UPLOAD_MAX_BYTES)) {
    const audioCtx = new AudioCtx();
    try {
      const arrayBuffer = await audioBlob.arrayBuffer();
      const decoded = await audioCtx.decodeAudioData(arrayBuffer);
      const { samples, sampleRate } = downsampleTo16kHzMono(decoded);

      const { maxPeak } = normalizePeakGain(samples);
      if (maxPeak < 0.0005) {
        throw new Error(
          'The recorded audio contains no audible sound. Check that the correct microphone is selected and unmuted.'
        );
      }

      const samplesPerSegment = TARGET_WAV_SEGMENT_SECONDS * sampleRate;
      const totalSegments = Math.max(1, Math.ceil(samples.length / samplesPerSegment));
      const segments: PreparedAudioSegment[] = [];

      for (let i = 0; i < totalSegments; i++) {
        const startSample = i * samplesPerSegment;
        const endSample = Math.min(samples.length, (i + 1) * samplesPerSegment);
        const slice = samples.subarray(startSample, endSample);
        const wavBlob = encodeWavFromFloat32(slice, sampleRate);
        const base64 = await blobToBase64(wavBlob);

        segments.push({
          segmentIndex: i,
          startSeconds: Number((startSample / sampleRate).toFixed(2)),
          endSeconds: Number((endSample / sampleRate).toFixed(2)),
          mimeType: 'audio/wav',
          blob: wavBlob,
          base64,
        });
      }

      return segments;
    } catch (err) {
      if (
        err instanceof Error &&
        err.message.includes('contains no audible sound')
      ) {
        throw err;
      }
      if (audioBlob.size > DIRECT_UPLOAD_MAX_BYTES) {
        throw new Error(
          'Unable to decode and split this large audio file in the browser. Convert it to MP3 or WAV and try again.'
        );
      }
      // Small file decode fallback: pass through directly
    } finally {
      await audioCtx.close().catch(() => {});
    }
  }

  const base64 = await blobToBase64(audioBlob);
  return [
    {
      segmentIndex: 0,
      startSeconds: 0,
      endSeconds: durationSecondsHint,
      mimeType: normalizedMime.startsWith('audio/') ? normalizedMime : 'audio/webm',
      blob: audioBlob,
      base64,
    },
  ];
}
