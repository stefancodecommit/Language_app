/**
 * Answer checker (research R6). A pure, deterministic function: the AI never decides correctness.
 *
 * Result values feed data-model.md AnswerAttempt.result and AnswerAttempt.diff.
 * `diff.positions` are word indices in the `closest` accepted answer (split on spaces), which the
 * UI highlights.
 */

/** `fill-in`: like text, but without typo tolerance, because one letter is often the answer. */
export type CheckMode = 'text' | 'fill-in' | 'speech' | 'choice';

/** The mode for a typed or chosen answer to this exercise. */
export function checkModeFor(e: { type: string; skill: string }): CheckMode {
  if (e.type === 'multiple-choice') return 'choice';
  return e.type === 'text-answer' && e.skill === 'writing' ? 'fill-in' : 'text';
}

export type DiffCategory =
  | 'none'
  | 'accent'
  | 'typo'
  | 'missing-word'
  | 'extra-word'
  | 'wrong-word'
  | 'word-order'
  | 'other';

export type CheckResult = {
  result: 'correct' | 'almost' | 'incorrect';
  /** The expected answer shown in feedback: the first entry of `answers`. */
  expected: string;
  /** The accepted answer that matched (correct or almost). */
  matched?: string;
  /** The accepted answer the response was compared with for `diff`. */
  closest: string;
  diff: { category: DiffCategory; positions: number[] };
};

const PUNCTUATION = /[¿¡.,!?;:"'“”‘’«»…()\-–—]/g;

export function normalise(input: string, opts: { diacritics?: boolean } = {}): string {
  let s = input.normalize('NFC').toLowerCase().replace(PUNCTUATION, ' ');
  if (opts.diacritics === false) s = s.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
  return s.replace(/\s+/g, ' ').trim();
}

/** Optimal string alignment distance (Damerau-Levenshtein with adjacent transpositions). */
export function osaDistance(a: string, b: string): number {
  const A = [...a];
  const B = [...b];
  const d: number[][] = Array.from({ length: A.length + 1 }, (_, i) =>
    Array.from({ length: B.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= A.length; i++) {
    for (let j = 1; j <= B.length; j++) {
      const cost = A[i - 1] === B[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) {
        v = Math.min(v, d[i - 2]![j - 2]! + 1);
      }
      d[i]![j] = v;
    }
  }
  return d[A.length]![B.length]!;
}

const words = (s: string) => (s ? s.split(' ') : []);
const letterCount = (s: string) => s.replace(/\s/g, '').length;

/** Word indices in `expected` that differ from `response` (positional; extra words ignored). */
function differingWords(response: string, expected: string): number[] {
  const r = words(response);
  const e = words(expected);
  const out: number[] = [];
  e.forEach((w, i) => {
    if (r[i] !== w) out.push(i);
  });
  return out.length ? out : [Math.max(0, e.length - 1)];
}

function multisetMissing(have: string[], want: string[]): number[] {
  const pool = new Map<string, number>();
  for (const w of have) pool.set(w, (pool.get(w) ?? 0) + 1);
  const missing: number[] = [];
  want.forEach((w, i) => {
    const n = pool.get(w) ?? 0;
    if (n > 0) pool.set(w, n - 1);
    else missing.push(i);
  });
  return missing;
}

function categorise(response: string, expected: string): CheckResult['diff'] {
  const r = words(response);
  const e = words(expected);
  const missingFromResponse = multisetMissing(r, e);
  const extraInResponse = multisetMissing(e, r);

  if (missingFromResponse.length === 0 && extraInResponse.length === 0) {
    return {
      category: 'word-order',
      positions: e.map((w, i) => (r[i] !== w ? i : -1)).filter((i) => i >= 0),
    };
  }
  if (r.length < e.length && extraInResponse.length === 0) {
    return { category: 'missing-word', positions: missingFromResponse };
  }
  if (r.length > e.length && missingFromResponse.length === 0) {
    return { category: 'extra-word', positions: [] };
  }
  if (r.length === e.length) {
    return {
      category: 'wrong-word',
      positions: e.map((w, i) => (r[i] !== w ? i : -1)).filter((i) => i >= 0),
    };
  }
  return { category: 'other', positions: missingFromResponse };
}

export function checkAnswer(
  response: string,
  answers: string[],
  opts: { acceptAlso?: string[]; mode?: CheckMode } = {},
): CheckResult {
  const mode = opts.mode ?? 'text';
  const candidates = [...answers, ...(opts.acceptAlso ?? [])];
  const expected = answers[0] ?? '';
  // Speech has no diacritics or punctuation, so those differences never count against it.
  const keep = mode !== 'speech';
  const r = normalise(response, { diacritics: keep });
  const norm = candidates.map((c) => normalise(c, { diacritics: keep }));

  const exact = norm.findIndex((n) => n === r && r !== '');
  if (exact >= 0) {
    const matched = candidates[exact]!;
    return {
      result: 'correct',
      expected,
      matched,
      closest: matched,
      diff: { category: 'none', positions: [] },
    };
  }

  if (mode !== 'choice' && r !== '') {
    // Missing or wrong diacritics only → almost (typed answers).
    if (keep) {
      const rPlain = normalise(response, { diacritics: false });
      const i = candidates.findIndex((c) => normalise(c, { diacritics: false }) === rPlain);
      if (i >= 0) {
        return {
          result: 'almost',
          expected,
          matched: candidates[i]!,
          closest: candidates[i]!,
          diff: { category: 'accent', positions: differingWords(r, norm[i]!) },
        };
      }
    }
    // One typo in an answer of at least 4 letters → almost, but not where a form is filled in:
    // "gusta" for "gustan" is the mistake itself, not a typo.
    const i =
      mode === 'fill-in'
        ? -1
        : norm.findIndex((n) => letterCount(n) >= 4 && osaDistance(r, n) === 1);
    if (i >= 0) {
      return {
        result: 'almost',
        expected,
        matched: candidates[i]!,
        closest: candidates[i]!,
        diff: { category: 'typo', positions: differingWords(r, norm[i]!) },
      };
    }
  }

  let best = 0;
  norm.forEach((n, i) => {
    if (osaDistance(r, n) < osaDistance(r, norm[best]!)) best = i;
  });
  const diff =
    r === '' || mode === 'choice'
      ? { category: 'other' as const, positions: [] }
      : categorise(r, norm[best]!);
  return { result: 'incorrect', expected, closest: candidates[best] ?? expected, diff };
}
