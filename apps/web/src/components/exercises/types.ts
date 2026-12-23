import type { ExerciseView, Level, SkipReason } from '@langapp/shared';

/** Props shared by all exercise components. */
export type ExerciseProps = {
  exercise: ExerciseView;
  level: Level;
  /** BCP 47 code of the course's target language, for `lang` attributes. */
  targetLang: string;
  /** Resolved URL of `exercise.prompt.audio`, if any. */
  audioUrl?: string | undefined;
  /** True once answered: inputs become read-only and the submit button disappears. */
  disabled?: boolean;
  onAnswer: (response: string) => void;
  onSkip: (reason: SkipReason) => void;
};

/** Reading aids (kana, romanisation) are shown at A1–A2 only (data-model.md Exercise.readingAid). */
export const showsReadingAid = (level: Level) => level === 'A1' || level === 'A2';
