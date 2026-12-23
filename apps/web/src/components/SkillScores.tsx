/** Score per skill as text and an accessible bar list (React Aria Meter). */
import { Label, Meter } from 'react-aria-components';
import { useTranslation } from 'react-i18next';
import { SKILLS, type Skill } from '@langapp/shared';

export function SkillScores(props: { scores: Record<Skill, number | null>; emptyLabel: string }) {
  const { t } = useTranslation();
  return (
    <ul className="skill-scores plain">
      {SKILLS.map((skill) => {
        const value = props.scores[skill];
        return (
          <li key={skill}>
            {value === null ? (
              <p className="skill-score">
                <span>{t(`skills.${skill}`)}</span>
                <span className="hint">{props.emptyLabel}</span>
              </p>
            ) : (
              <Meter value={value} className="meter">
                {({ percentage, valueText }) => (
                  <>
                    <div className="skill-score">
                      <Label>{t(`skills.${skill}`)}</Label>
                      <span>{valueText}</span>
                    </div>
                    <div className="bar" aria-hidden="true">
                      <div className="fill" style={{ width: `${percentage}%` }} />
                    </div>
                  </>
                )}
              </Meter>
            )}
          </li>
        );
      })}
    </ul>
  );
}
