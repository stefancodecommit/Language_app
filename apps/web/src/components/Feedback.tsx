/**
 * Feedback after an answer (T069; FR-008, US1 scenario 3). The result is given as text and an
 * icon (never colour only) and announced via a live region. Differing words are marked with
 * <mark> plus hidden text for screen readers.
 */
import { useTranslation } from 'react-i18next';
import type { AttemptFeedback } from '@langapp/shared';
import { AudioPlayer } from './AudioPlayer.js';
import { ExplanationPanel } from './ExplanationPanel.js';

const ICON: Record<AttemptFeedback['result'], string> = {
  correct: '✓',
  almost: '≈',
  incorrect: '✗',
  skipped: '→',
};

const HINTED = ['accent', 'typo', 'missing-word', 'extra-word', 'wrong-word', 'word-order'];

function Highlighted({
  text,
  positions,
  lang,
  dir,
}: {
  text: string;
  positions: number[];
  lang: string;
  dir: 'ltr' | 'rtl';
}) {
  const { t } = useTranslation();
  const marked = new Set(positions);
  const words = text.split(' ');
  return (
    <span lang={lang} dir={dir}>
      {words.map((w, i) => (
        <span key={i}>
          {i > 0 && ' '}
          {marked.has(i) ? (
            <mark>
              {w}
              <span className="visually-hidden"> ({t('feedback.differs')})</span>
            </mark>
          ) : (
            w
          )}
        </span>
      ))}
    </span>
  );
}

export function Feedback(props: {
  feedback: AttemptFeedback;
  targetLang: string;
  targetDir?: 'ltr' | 'rtl';
  /** Speaking: the model audio, offered after answering. */
  exampleAudioUrl?: string;
  /** Where to ask for an explanation of this attempt (practice sessions only). */
  explanation?: { sessionId: string; attemptIndex: number };
}) {
  const { t } = useTranslation();
  const f = props.feedback;
  const lang = props.targetLang;
  const dir = props.targetDir ?? 'ltr';
  const skipped = f.result === 'skipped';
  // Highlight differing words only when some words match; marking all of them says nothing.
  const wordCount = f.closest.split(' ').length;
  const showDiff =
    !skipped &&
    f.result !== 'correct' &&
    f.diff.positions.length > 0 &&
    new Set(f.diff.positions).size < wordCount;
  const diffOnExpected = showDiff && f.closest === f.expected;

  return (
    <section
      className={`feedback feedback-${f.result}`}
      aria-label={t(`feedback.result.${f.result}`)}
    >
      <p role="status" className="feedback-result">
        <span className="feedback-icon" aria-hidden="true">
          {ICON[f.result]}
        </span>{' '}
        <strong>{t(`feedback.result.${f.result}`)}</strong>
        {!skipped && <> · {t('feedback.points', { count: f.points })}</>}
      </p>
      {skipped && <p>{t('feedback.skippedNote')}</p>}

      <dl className="feedback-details">
        {!skipped && (
          <>
            <dt>
              {f.recognisedText !== undefined ? t('feedback.recognised') : t('feedback.yourAnswer')}
            </dt>
            <dd lang={lang} dir={dir}>
              {f.response || t('feedback.empty')}
            </dd>
          </>
        )}
        <dt>{t('feedback.expected')}</dt>
        <dd>
          {diffOnExpected ? (
            <Highlighted text={f.expected} positions={f.diff.positions} lang={lang} dir={dir} />
          ) : (
            <span lang={lang} dir={dir}>
              {f.expected}
            </span>
          )}
        </dd>
        {showDiff && !diffOnExpected && (
          <>
            <dt>{t('feedback.comparedWith')}</dt>
            <dd>
              <Highlighted text={f.closest} positions={f.diff.positions} lang={lang} dir={dir} />
            </dd>
          </>
        )}
        {f.alsoAcceptable.length > 0 && (
          <>
            <dt>{t('feedback.alsoAcceptable')}</dt>
            <dd>
              <ul className="plain">
                {f.alsoAcceptable.map((a) => (
                  <li key={a} lang={lang} dir={dir}>
                    {a}
                  </li>
                ))}
              </ul>
            </dd>
          </>
        )}
        {f.transcript && (
          <>
            <dt>{t('feedback.transcript')}</dt>
            <dd className="transcript" lang={lang} dir={dir}>
              {f.transcript}
            </dd>
          </>
        )}
      </dl>
      {!skipped && f.result !== 'correct' && HINTED.includes(f.diff.category) && (
        <p className="hint">{t(`feedback.diffHint.${f.diff.category}`)}</p>
      )}
      {props.explanation && (f.result === 'incorrect' || f.result === 'almost') && (
        <ExplanationPanel
          sessionId={props.explanation.sessionId}
          attemptIndex={props.explanation.attemptIndex}
          available={f.explanationAvailable}
        />
      )}
      {props.exampleAudioUrl && (
        <div className="example-audio">
          <p>{t('feedback.listen')}</p>
          <AudioPlayer src={props.exampleAudioUrl} />
        </div>
      )}
    </section>
  );
}
