/** T052 — scoring (data-model.md AnswerAttempt.points, Session.score; research R6). */
import { describe, expect, it } from 'vitest';
import type { Result, Skill } from '@langapp/shared';
import { pointsFor, reviewAccuracy, scoreSession } from '../../src/services/scoring/index.js';

const a = (skill: Skill, result: Result, exerciseId = `${skill}-${result}`) => ({
  exerciseId,
  skill,
  result,
  points: pointsFor(result),
});

describe('pointsFor', () => {
  it('gives 10 / 5 / 0 / 0 points', () => {
    expect(pointsFor('correct')).toBe(10);
    expect(pointsFor('almost')).toBe(5);
    expect(pointsFor('incorrect')).toBe(0);
    expect(pointsFor('skipped')).toBe(0);
  });
});

describe('scoreSession', () => {
  it('computes overall and per-skill percentages', () => {
    const score = scoreSession([
      a('reading', 'correct'),
      a('reading', 'incorrect'),
      a('writing', 'almost'),
      a('listening', 'correct'),
      a('speaking', 'correct'),
    ]);
    // 10 + 0 + 5 + 10 + 10 = 35 of 50
    expect(score.overall).toBe(70);
    expect(score.perSkill).toEqual({ reading: 50, writing: 50, listening: 100, speaking: 100 });
  });

  it('leaves skipped exercises out of points possible', () => {
    const score = scoreSession([
      a('reading', 'correct'),
      a('speaking', 'skipped'),
      a('speaking', 'skipped', 's2'),
    ]);
    expect(score.overall).toBe(100);
    expect(score.perSkill.speaking).toBeNull();
  });

  it('rounds to whole numbers', () => {
    const score = scoreSession([
      a('writing', 'correct'),
      a('writing', 'incorrect', 'w2'),
      a('writing', 'incorrect', 'w3'),
    ]);
    expect(score.overall).toBe(33);
    expect(score.perSkill.writing).toBe(33);
    expect(
      scoreSession([
        a('writing', 'correct'),
        a('writing', 'almost', 'w2'),
        a('writing', 'almost', 'w3'),
      ]).overall,
    ).toBe(67);
  });

  it('gives null for a skill without exercises and 0 overall when nothing was scored', () => {
    const score = scoreSession([a('reading', 'skipped')]);
    expect(score.overall).toBe(0);
    expect(score.perSkill).toEqual({
      reading: null,
      writing: null,
      listening: null,
      speaking: null,
    });
  });
});

describe('reviewAccuracy', () => {
  it('is null without review items and the share correct otherwise', () => {
    const attempts = [
      a('reading', 'correct', 'r1'),
      a('writing', 'almost', 'w1'),
      a('reading', 'incorrect', 'r2'),
    ];
    expect(reviewAccuracy(attempts, [])).toBeNull();
    expect(reviewAccuracy(attempts, ['r1', 'w1'])).toBe(50);
  });
});
