import { Fragment } from 'preact';
import { MarkKind, MarkedText } from '@domain/marked-text';
import SearchFold, { type FoldPiece } from '@models/search/search-fold';

const Pieces = ({ pieces }: { pieces: readonly FoldPiece[] }) => (
  <>
    {pieces.map((piece, at) => (
      // eslint-disable-next-line react/no-array-index-key
      <Fragment key={at}>
        {piece.matched ? <mark className="browse__match">{piece.text}</mark> : piece.text}
      </Fragment>
    ))}
  </>
);

interface Props {
  value: string;
  words: readonly string[];
}

const MarkedValue = ({ value, words }: Props) => (
  <>
    {SearchFold.segments(value, words).map((segment, at) => (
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
