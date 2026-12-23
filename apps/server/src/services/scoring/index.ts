/** Scoring (T061; research R6, data-model.md AnswerAttempt.points and Session.score). */
import { SKILLS, type Result, type SessionScore, type Skill } from '@langapp/shared';

const POINTS: Record<Result, 0 | 5 | 10> = { correct: 10, almost: 5, incorrect: 0, skipped: 0 };
const MAX_POINTS = 10;

export function pointsFor(result: Result): 0 | 5 | 10 {
  return POINTS[result];
}

type Scored = { exerciseId: string; skill: Skill; result: Result; points: number };

const percent = (points: number, possible: number) => Math.round((100 * points) / possible);

/** Skipped exercises are left out of points possible; a skill with nothing scored is `null`. */
export function scoreSession(attempts: Scored[]): SessionScore {
  const scored = attempts.filter((a) => a.result !== 'skipped');
  const sum = (list: Scored[]) => list.reduce((n, a) => n + a.points, 0);
  const perSkill = Object.fromEntries(
    SKILLS.map((skill) => {
      const list = scored.filter((a) => a.skill === skill);
      return [skill, list.length ? percent(sum(list), list.length * MAX_POINTS) : null];
    }),
  ) as SessionScore['perSkill'];
  return {
    overall: scored.length ? percent(sum(scored), scored.length * MAX_POINTS) : 0,
    perSkill,
  };
}

/** Share of review items answered correctly (data-model.md Session.reviewAccuracy, SC-006). */
export function reviewAccuracy(attempts: Scored[], reviewIds: string[]): number | null {
  const review = attempts.filter((a) => reviewIds.includes(a.exerciseId) && a.result !== 'skipped');
  if (!review.length) return null;
  return percent(review.filter((a) => a.result === 'correct').length, review.length);
}
