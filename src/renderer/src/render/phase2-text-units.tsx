import { Fragment } from 'react';
import { graphemeUnits, wordUnits } from './reveal';

/** Stable native text layout: trailing whitespace keeps its original break opportunity outside the paint face. */
export function Phase2TextUnits({
  text,
  locale,
  unit,
}: {
  text: string;
  locale?: string;
  unit: 'word' | 'grapheme';
}) {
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
                data-reveal-word={unit === 'word' ? '' : undefined}
                style={{ display: 'inline-block', position: 'relative', whiteSpace: 'nowrap' }}
              >
                {unit === 'word'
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
