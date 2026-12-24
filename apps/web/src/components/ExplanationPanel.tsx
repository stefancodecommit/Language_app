/**
 * Mistake explanation by the local AI (T095; US3, FR-016–FR-018). Streams the text into a polite
 * live region that is marked busy while it arrives, so screen readers read it once it is complete.
 * It sits below the content's expected answer, which it never replaces (research R4).
 */
import { useEffect, useRef, useState } from 'react';
import { Button } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client.js';
import { useApi } from '../api/context.js';

type State = 'idle' | 'streaming' | 'done' | 'error';

export function ExplanationPanel(props: {
  sessionId: string;
  attemptIndex: number;
  available: boolean;
}) {
  const { t } = useTranslation();
  const api = useApi();
  const [state, setState] = useState<State>('idle');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  if (!props.available) {
    return <p className="note explanation-unavailable">{t('explanation.unavailable')}</p>;
  }

  const start = async () => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setState('streaming');
    setText('');
    setError('');
    let failed = false;
    try {
      await api.stream(
        `/sessions/${props.sessionId}/attempts/${props.attemptIndex}/explanation`,
        (event) => {
          if (typeof event.delta === 'string') setText((x) => x + (event.delta as string));
          const e = event.error as { message?: string } | undefined;
          if (e) {
            failed = true;
            setError(e.message ?? t('explanation.failed'));
          }
        },
        controller.signal,
      );
      setState(failed ? 'error' : 'done');
    } catch (err) {
      if (controller.signal.aborted) return;
      setError(err instanceof ApiError ? err.message : t('explanation.failed'));
      setState('error');
    }
  };

  return (
    <section className="explanation" aria-labelledby={`expl-${props.attemptIndex}`}>
      <h3 id={`expl-${props.attemptIndex}`} className="explanation-title">
        {t('explanation.title')}
      </h3>
      {state === 'idle' ? (
        <div className="actions">
          <Button onPress={() => void start()} aria-describedby={`expl-note-${props.attemptIndex}`}>
            {t('explanation.ask')}
          </Button>
        </div>
      ) : (
        <>
          {state === 'streaming' && !text && <p className="hint">{t('explanation.working')}</p>}
          <div className="explanation-text" aria-live="polite" aria-busy={state === 'streaming'}>
            {text}
          </div>
          {state === 'error' && (
            <>
              <p role="alert">{error}</p>
              <div className="actions">
                <Button onPress={() => void start()}>{t('errors.retry')}</Button>
              </div>
            </>
          )}
        </>
      )}
      <p className="hint" id={`expl-note-${props.attemptIndex}`}>
        {t('explanation.note')}
      </p>
    </section>
  );
}
