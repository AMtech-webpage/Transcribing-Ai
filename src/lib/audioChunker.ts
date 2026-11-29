export interface PreparedAudioSegment {
  segmentIndex: number;
  startSeconds: number;
  endSeconds: number;
  mimeType: string;
  blob: Blob;
  base64: string;
}

const DIRECT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024; // 10 MB direct pass-through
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

function encodeWavFromFloat32(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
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
    const s = Math.max(-1, Math.min(1, samples[i]));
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

export async function prepareAudioSegmentsForGemini(
  audioBlob: Blob,
  durationSecondsHint = 0
): Promise<PreparedAudioSegment[]> {
  const normalizedMime = (audioBlob.type || 'audio/webm').split(';')[0];

  if (audioBlob.size <= DIRECT_UPLOAD_MAX_BYTES) {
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

  // Larger audio: decode and slice into valid 16kHz mono WAV segments so every segment is self-contained
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable to segment large audio files in this browser.');
  }

  const arrayBuffer = await audioBlob.arrayBuffer();
  const audioCtx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await audioCtx.decodeAudioData(arrayBuffer);
  } finally {
    await audioCtx.close().catch(() => {});
  }

  const { samples, sampleRate } = downsampleTo16kHzMono(decoded);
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
}
