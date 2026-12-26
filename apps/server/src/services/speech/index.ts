/**
 * Speech assessment (T063; research R5, FR-010). The recogniser turns a WAV recording into text;
 * the checker then compares that text with the accepted answers in speaking mode.
 */
import { MAX_SPEECH_TRIES } from '@langapp/shared';
import { checkAnswer, normalise, type CheckResult } from '../checker/index.js';

export type Recognition = { text: string; confidence: number };

export type SpeechRecogniser = {
  transcribe(input: {
    wav: Buffer;
    /** Course speech language, e.g. `es` (data-model.md Course.speechLanguage). */
    language: string;
    /** Keep the recording in the recordings folder (data-model.md LearnerProfile.keepRecordings). */
    keep: boolean;
    /** The expected answer; used only by the fake recogniser in tests. */
    hint?: string;
  }): Promise<Recognition>;
};

/** Average token probability below which the learner is asked to try again (tuned by SC-008). */
export const UNCERTAIN_BELOW = 0.45;

export type SpeechAssessment =
  | { kind: 'uncertain'; tries: number; triesLeft: number }
  | { kind: 'scored'; tries: number; text: string; confidence: number; check: CheckResult };

/** More readings than this are not tried (a sentence with several numbers ending in 1). */
const MAX_READINGS = 30;

/**
 * The ways to read the digits in recognised text as words: "Tengo 30 años" → "tengo treinta años".
 * Empty when there is nothing to replace. A number without words in the course stays as it is.
 */
export function readNumbers(text: string, numberWords: readonly (readonly string[])[]): string[] {
  let found = false;
  let readings = [''];
  for (const token of normalise(text).split(' ')) {
    const spoken = /^\d+$/.test(token) ? numberWords[Number(token)] : undefined;
    if (spoken) found = true;
    readings = readings
      .flatMap((r) => (spoken ?? [token]).map((w) => `${r} ${w}`.trim()))
      .slice(0, MAX_READINGS);
  }
  return found ? readings : [];
}

const RANK = { correct: 0, almost: 1, incorrect: 2 };

export function assessRecognition(
  rec: Recognition,
  exercise: { answers: string[]; acceptAlso?: string[] },
  previousTries: number,
  numberWords: readonly (readonly string[])[] = [],
): SpeechAssessment {
  const tries = previousTries + 1;
  const text = rec.text.trim();
  const uncertain = text === '' || rec.confidence < UNCERTAIN_BELOW;
  if (uncertain && tries < MAX_SPEECH_TRIES) {
    return { kind: 'uncertain', tries, triesLeft: MAX_SPEECH_TRIES - tries };
  }
  // The best result counts; on a tie the reading in words, so the feedback points at real mistakes.
  const check = [...readNumbers(text, numberWords), text]
    .map((t) =>
      checkAnswer(t, exercise.answers, { acceptAlso: exercise.acceptAlso ?? [], mode: 'speech' }),
    )
    .reduce((best, c) => (RANK[c.result] < RANK[best.result] ? c : best));
  // After the last uncertain try the answer counts as incorrect (spec edge case).
  const final: CheckResult = uncertain
    ? { ...check, result: 'incorrect', matched: undefined }
    : check;
  return { kind: 'scored', tries, text, confidence: rec.confidence, check: final };
}

/** Used when no speech model is installed: every call fails as unavailable. */
export const unavailableRecogniser: SpeechRecogniser = {
  transcribe: async () => {
    throw new Error('speech recognition is not available');
  },
};
