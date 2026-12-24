/** T099 — the level-up suggestion (FR-023, data-model.md "Level suggestion"). */
import { describe, expect, it } from 'vitest';
import { levelUpSuggestion } from '../../src/services/progress/level-up.js';

describe('levelUpSuggestion', () => {
  it('suggests the next level when the last 5 sessions at the level average ≥ 80%', () => {
    expect(levelUpSuggestion('A1', [80, 80, 80, 80, 80])).toBe('A2');
    expect(levelUpSuggestion('B1', [100, 70, 90, 60, 80])).toBe('B2');
  });

  it('does not suggest below 80%', () => {
    expect(levelUpSuggestion('A1', [80, 80, 80, 80, 79])).toBeNull();
  });

  it('only looks at the last five sessions (most recent first)', () => {
    expect(levelUpSuggestion('A1', [90, 90, 90, 90, 90, 0, 0, 0])).toBe('A2');
    expect(levelUpSuggestion('A1', [0, 90, 90, 90, 90, 90])).toBeNull();
  });

  it('needs at least five sessions', () => {
    expect(levelUpSuggestion('A1', [100, 100, 100, 100])).toBeNull();
    expect(levelUpSuggestion('A1', [])).toBeNull();
  });

  it('never suggests beyond C2', () => {
    expect(levelUpSuggestion('C2', [100, 100, 100, 100, 100])).toBeNull();
  });
});
