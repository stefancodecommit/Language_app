/** What a chapter round means for its chapter, on the summary screen (002 US1 scenario 5). */
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { ChapterRoundResult } from '@langapp/shared';

export function ChapterResult({ result }: { result: ChapterRoundResult }) {
  const { t } = useTranslation();
  return (
    <section className="chapter-result" aria-labelledby="chapter-result-title">
      <h2 id="chapter-result-title">
        <span aria-hidden="true">{result.finished ? '✓ ' : ''}</span>
        {result.finished ? t('chapter.done') : t('chapter.notDone')}
      </h2>
      {!result.finished && result.bestScore < 70 && (
        <p>{t('chapter.needScore', { percent: result.bestScore })}</p>
      )}
      {!result.finished && result.partsMissing.length > 0 && (
        <p>
          {t('chapter.partsMissing', {
            parts: result.partsMissing.map((p) => t(`chapter.tab.${p}`)).join(', '),
          })}
        </p>
      )}
      <div className="actions">
        <Link to={`/chapters/${result.chapterId}`}>{t('chapter.back')}</Link>
        {result.finished && result.nextChapterId && (
          <Link to={`/chapters/${result.nextChapterId}`}>{t('chapter.next')}</Link>
        )}
      </div>
    </section>
  );
}
