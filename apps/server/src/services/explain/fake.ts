/**
 * Deterministic fake explainer (T092), used when LANGAPP_FAKE_LLM=1 (tests and end-to-end runs
 * without the 2.5 GB model). Builds a Dutch text from the prompt's facts and streams it word by word.
 */
import type { Explainer } from './types.js';

const field = (user: string, label: string) =>
  new RegExp(`^${label}: (.*)$`, 'm').exec(user)?.[1]?.trim() ?? '';

export function createFakeExplainer(opts: { delayMs?: number } = {}): Explainer {
  return {
    modelId: 'fake-explainer',
    async explain(prompt, onDelta, signal) {
      const expected = field(prompt.user, 'Juiste antwoord');
      const kind = field(prompt.user, 'Gevonden verschil').replace(/\.$/, '');
      const tags = field(prompt.user, 'Grammaticaonderwerpen').replace(/\.$/, '');
      const text = [
        `Soort fout: ${kind}.`,
        `Het juiste antwoord is ${expected}.`,
        tags ? `Let op: ${tags}.` : '',
        'Tip: lees je antwoord nog eens hardop en vergelijk het woord voor woord.',
      ]
        .filter(Boolean)
        .join(' ');
      for (const piece of text.match(/\S+\s*/g) ?? []) {
        if (signal?.aborted) throw new Error('aborted');
        onDelta(piece);
        if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      }
      return text;
    },
  };
}
