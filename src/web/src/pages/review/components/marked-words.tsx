import { Fragment } from 'preact';
import { MarkKind, MarkedText } from '@domain/marked-text';

const MarkedWords = ({ text }: { text: string }) => (
  <>
    {MarkedText.parse(text).map((segment, at) => (
      // eslint-disable-next-line react/no-array-index-key
      <Fragment key={at}>
        {segment.kind === MarkKind.Text ? segment.text : (
          <span className={`${MarkedText.MARK_CLASS} mark--${segment.kind}`} data-kind={segment.kind}>
            {segment.text}
          </span>
        )}
      </Fragment>
    ))}
  </>
);

export default MarkedWords;
