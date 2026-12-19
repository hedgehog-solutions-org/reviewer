import { Fragment } from 'preact';
import { MarkKind, MarkedText } from '@domain/marked-text';
import { Match } from '@domain/search';
import SearchFold, { type FoldPiece } from '@models/search/search-fold';

// WHY: a word found as typed is marked; one that only comes close is underlined, dotted.
export const Pieces = ({ pieces }: { pieces: readonly FoldPiece[] }) => (
  <>
    {pieces.map((piece, at) => {
      const mark = piece.close ? 'browse__match browse__match--close' : 'browse__match';

      return (
        // eslint-disable-next-line react/no-array-index-key
        <Fragment key={at}>
          {piece.matched ? <mark className={mark}>{piece.text}</mark> : piece.text}
        </Fragment>
      );
    })}
  </>
);

interface Props {
  value: string;
  words: readonly string[];
  match?: Match;
}

const MarkedValue = ({ value, words, match = Match.Exact }: Props) => (
  <>
    {SearchFold.segments(value, words, match).map((segment, at) => (
      // eslint-disable-next-line react/no-array-index-key
      <Fragment key={at}>
        {segment.kind === MarkKind.Text ? <Pieces pieces={segment.pieces} /> : (
          <span className={`${MarkedText.MARK_CLASS} mark--${segment.kind}`} data-kind={segment.kind}>
            {segment.kind === MarkKind.Unreadable
              ? segment.pieces.map((piece) => piece.text).join('')
              : <Pieces pieces={segment.pieces} />}
          </span>
        )}
      </Fragment>
    ))}
  </>
);

export default MarkedValue;
