/**
 * Deterministic fake recogniser (T063), used when LANGAPP_FAKE_SPEECH=1 (tests and end-to-end
 * runs without a speech model). A recording of at least 0.3 s "says" the expected answer; a
 * shorter one is heard as nothing.
 */
import type { SpeechRecogniser } from './index.js';

const WAV_HEADER = 44;
const MIN_BYTES = WAV_HEADER + 16_000 * 2 * 0.3;

export function createFakeRecogniser(): SpeechRecogniser {
  return {
    transcribe: async ({ wav, hint }) =>
      wav.length >= MIN_BYTES ? { text: hint ?? '', confidence: 0.9 } : { text: '', confidence: 0 },
  };
}
