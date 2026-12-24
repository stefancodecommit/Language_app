/**
 * Score trend (FR-021): a small line chart with a one-sentence summary as its accessible name,
 * and the same numbers as a table, which is the full text alternative.
 */
import { useTranslation } from 'react-i18next';
import type { CourseProgress } from '@langapp/shared';
import { formatDate } from '../lib/format.js';

const W = 320;
const H = 120;
const PAD = 10;

export function ScoreTrend({ sessions }: { sessions: CourseProgress['sessions'] }) {
  const { t } = useTranslation();
  const n = sessions.length;
  const x = (i: number) => (n === 1 ? W / 2 : PAD + (i * (W - 2 * PAD)) / (n - 1));
  const y = (v: number) => H - PAD - (v * (H - 2 * PAD)) / 100;
  const points = sessions.map((s, i) => `${x(i)},${y(s.overall)}`).join(' ');
  return (
    <>
      <svg
        className="trend"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={t('progress.trendSummary', {
          count: n,
          first: sessions[0]?.overall ?? 0,
          last: sessions.at(-1)?.overall ?? 0,
        })}
      >
        {[0, 50, 100].map((v) => (
          <line key={v} x1={PAD} x2={W - PAD} y1={y(v)} y2={y(v)} className="trend-grid" />
        ))}
        <polyline points={points} className="trend-line" fill="none" />
        {sessions.map((s, i) => (
          <circle key={s.sessionId} cx={x(i)} cy={y(s.overall)} r={3.5} className="trend-dot" />
        ))}
      </svg>
      <table className="trend-table">
        <caption>{t('progress.trend')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('progress.date')}</th>
            <th scope="col">{t('progress.level')}</th>
            <th scope="col">{t('progress.score')}</th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.sessionId}>
              <td>{formatDate(s.completedAt)}</td>
              <td>{s.level}</td>
              <td>{s.overall}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
