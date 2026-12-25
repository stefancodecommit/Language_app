/** A chapter's text or dialogue: audio, the text with speakers, and a Dutch translation on request. */
import { useState } from 'react';
import { Switch } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import type { LessonTextView } from '@langapp/shared';
import { AudioPlayer } from './AudioPlayer.js';
import type { TargetLang } from './LessonBlocks.js';

export function LessonText(props: {
  text: LessonTextView;
  target: TargetLang;
  audioUrl: (path: string) => string;
}) {
  const { t } = useTranslation();
  const { text, target } = props;
  const [translated, setTranslated] = useState(false);
  return (
    <div className="lesson-text">
      <h3 lang={target.lang} dir={target.dir}>
        {text.title}
      </h3>
      <div className="actions">
        <AudioPlayer
          src={props.audioUrl(text.audio)}
          label={t('lesson.playText')}
          visibleLabel={t('lesson.playText')}
        />
        <Switch isSelected={translated} onChange={setTranslated}>
          <span className="indicator" aria-hidden="true" />
          {t('lesson.showTranslation')}
        </Switch>
      </div>
      <ol className="dialogue plain">
        {text.lines.map((line, i) => (
          <li key={i}>
            {line.speaker && <strong className="speaker">{line.speaker}</strong>}
            {line.speaker && <span aria-hidden="true">: </span>}
            <span lang={target.lang} dir={target.dir}>
              {line.text}
            </span>
            {translated && <span className="translation"> {line.translation}</span>}
          </li>
        ))}
      </ol>
      {text.glossary.length > 0 && (
        <dl className="glossary">
          {text.glossary.map((g) => (
            <div key={g.word}>
              <dt lang={target.lang} dir={target.dir}>
                {g.word}
              </dt>
              <dd>{g.meaning}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
