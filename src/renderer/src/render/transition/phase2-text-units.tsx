import { Fragment } from 'react';
import { readsRightToLeft } from '../../../../shared/words/text';
import { graphemeUnits, wordUnits } from './reveal';

/**
 * Stable native text layout: trailing whitespace keeps its original break opportunity outside the paint face. Words
 * with Hebrew or Arabic among them stay in the line, whole: as boxes they would stand from left to right, and letters
 * that join would come apart. They fade in their turn.
 */
export function Phase2TextUnits({
  text,
  locale,
  unit,
  paintOnly = false,
}: {
  text: string;
  locale?: string;
  unit: 'word' | 'grapheme';
  paintOnly?: boolean;
}) {
  const inLine = paintOnly || readsRightToLeft(text);
  return (
    <>
      {wordUnits(text, locale).map((word, index) => {
        const pieces = /^(\s*)(.*?)(\s*)$/su.exec(word);
        const leading = pieces?.[1] ?? '';
        const body = pieces?.[2] ?? word;
        const space = pieces?.[3] ?? '';
        return (
          <Fragment key={index}>
            {leading}
            {body && (
              <span
                data-reveal-word={!paintOnly && unit === 'word' ? '' : undefined}
                data-reveal-grapheme={inLine && !paintOnly && unit === 'grapheme' ? '' : undefined}
                data-rework-word={paintOnly ? '' : undefined}
                style={
                  inLine
                    ? { display: 'inline' }
                    : { display: 'inline-block', position: 'relative', whiteSpace: 'nowrap' }
                }
              >
                {unit === 'word' || inLine
                  ? body
                  : graphemeUnits(body, locale).map((cluster, at) => (
                      <span
                        key={at}
                        data-reveal-grapheme=""
                        style={{ display: 'inline-block', position: 'relative' }}
                      >
                        {cluster}
                      </span>
                    ))}
              </span>
            )}
            {space}
          </Fragment>
        );
      })}
    </>
  );
}
