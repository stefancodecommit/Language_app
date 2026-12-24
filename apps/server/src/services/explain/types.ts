/** A local model that turns a prompt into a streamed explanation. */
import type { ExplanationPrompt } from './prompt.js';

export type Explainer = {
  /** Stored with the explanation (data-model.md AnswerAttempt.explanation.model). */
  readonly modelId: string;
  /** Streams text through `onDelta` and resolves with the full text. */
  explain(
    prompt: ExplanationPrompt,
    onDelta: (text: string) => void,
    signal?: AbortSignal,
  ): Promise<string>;
};
