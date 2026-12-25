/**
 * Lesson text (002 T024; research C2): structured blocks, never HTML. `{{…}}` marks
 * target-language words, rendered with the course's language and direction (WCAG 3.1.2).
 */
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import type { LessonBlock } from '@langapp/shared';
import { AudioPlayer } from './AudioPlayer.js';

export type TargetLang = { lang: string; dir: 'ltr' | 'rtl' };

/** Text with `{{…}}` parts in the target language; everything is rendered as text. */
export function MarkedText({ text, target }: { text: string; target: TargetLang }) {
  const parts = text.split(/\{\{(.+?)\}\}/);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} lang={target.lang} dir={target.dir} className="target">
            {part}
          </span>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

export function LessonBlocks(props: {
  blocks: LessonBlock[];
  target: TargetLang;
  audioUrl: (path: string) => string;
}) {
  const { t } = useTranslation();
  const { target } = props;
  return (
    <div className="lesson-blocks">
      {props.blocks.map((b, i) => {
        switch (b.type) {
          case 'p':
            return (
              <p key={i}>
                <MarkedText text={b.text} target={target} />
              </p>
            );
          case 'list':
            return (
              <ul key={i}>
                {b.items.map((item, j) => (
                  <li key={j}>
                    <MarkedText text={item} target={target} />
                  </li>
                ))}
              </ul>
            );
          case 'table':
            return (
              <table key={i} className="lesson-table">
                <thead>
                  <tr>
                    {b.head.map((h, j) =>
                      // An empty corner cell is not a header (axe: empty-table-header).
                      h.trim() ? (
                        <th key={j} scope="col">
                          <MarkedText text={h} target={target} />
                        </th>
                      ) : (
                        <td key={j} />
                      ),
                    )}
                  </tr>
                </thead>
                <tbody>
                  {b.rows.map((row, j) => (
                    <tr key={j}>
                      {row.map((cell, k) =>
                        k === 0 ? (
                          <th key={k} scope="row">
                            <MarkedText text={cell} target={target} />
                          </th>
                        ) : (
                          <td key={k}>
                            <MarkedText text={cell} target={target} />
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          case 'example':
            return (
              <div key={i} className="lesson-example">
                <p>
                  <span lang={target.lang} dir={target.dir} className="target">
                    {b.target}
                  </span>
                  <br />
                  <span className="translation">{b.translation}</span>
                </p>
                {b.audio && (
                  <AudioPlayer
                    src={props.audioUrl(b.audio)}
                    label={t('lesson.playExample', { text: b.target })}
                    visibleLabel={t('lesson.play')}
                  />
                )}
              </div>
            );
          case 'tip':
            return (
              <p key={i} className="lesson-tip">
                <strong>{t('lesson.tip')}: </strong>
                <MarkedText text={b.text} target={target} />
              </p>
            );
        }
      })}
    </div>
  );
}
