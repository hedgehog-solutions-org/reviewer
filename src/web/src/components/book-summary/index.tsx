import { Fragment } from 'preact';
import { type SummaryLines, SummaryTone } from '@models/search/book-summary-text';

const SEPARATOR = ' · ';

const BookSummary = ({ summary }: { summary: SummaryLines }) => (
  <div className="book-summary">
    <div className="book-summary__title">{summary.title}</div>
    {summary.lines.filter((line) => line.pieces.length > 0).map((line, at) => (
      // eslint-disable-next-line react/no-array-index-key
      <div key={at} className={`book-summary__line book-summary__line--${line.size}`}>
        {line.pieces.map((piece, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <Fragment key={index}>
            {index > 0 && SEPARATOR}
            {piece.tone === SummaryTone.Plain ? piece.text : (
              <span className={`book-summary__status book-summary__status--${piece.tone}`}>
                {piece.text}
              </span>
            )}
          </Fragment>
        ))}
      </div>
    ))}
  </div>
);

export default BookSummary;
