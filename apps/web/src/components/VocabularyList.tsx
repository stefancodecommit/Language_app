/** New words of a chapter, each with its meaning, an example and audio (002 FR-005). */
import { useTranslation } from 'react-i18next';
import type { VocabularyView } from '@langapp/shared';
import { AudioPlayer } from './AudioPlayer.js';
import type { TargetLang } from './LessonBlocks.js';

export function VocabularyList(props: {
  words: VocabularyView[];
  target: TargetLang;
  audioUrl: (path: string) => string;
}) {
  const { t } = useTranslation();
  const { target } = props;
  return (
    <ul className="vocabulary plain">
      {props.words.map((w) => (
        <li key={w.id} className="word">
          <p className="word-head">
            <span lang={target.lang} dir={target.dir} className="word-term">
              {w.term}
            </span>
            <span className="hint"> · {t(`lesson.pos.${w.partOfSpeech}`)}</span>
          </p>
          <p className="word-meaning">{w.meaning}</p>
          <p className="word-example">
            <span lang={target.lang} dir={target.dir}>
              {w.example.text}
            </span>
            <br />
            <span className="translation">{w.example.translation}</span>
          </p>
          <div className="actions">
            <AudioPlayer
              src={props.audioUrl(w.audio)}
              label={t('lesson.playWord', { term: w.term })}
              visibleLabel={t('lesson.pronunciation')}
            />
            <AudioPlayer
              src={props.audioUrl(w.example.audio)}
              label={t('lesson.playWordExample', { term: w.term })}
              visibleLabel={t('lesson.example')}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
