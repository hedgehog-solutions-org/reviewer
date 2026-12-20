import ArchiveBoxIcon from '@components/icons/archive-box';
import type { ArchiveReference } from '@models/search/book-summary-text';
import TermMarks from '@models/search/term-marks';
import { Pieces } from './marked-value';

interface Props {
  archive: ArchiveReference;
  terms: string;
}

// WHY: which archive file a book is: the archive's name, then its reference, never cut short.
const ReferencePill = ({ archive, terms }: Props) => (
  <span className="browse__reference">
    <ArchiveBoxIcon className="browse__reference-icon" />
    <span className="browse__reference-archive">{archive.name}</span>

    {archive.reference && (
      <span className="browse__reference-code">
        <Pieces pieces={TermMarks.pieces(archive.reference, terms)} />
      </span>
    )}
  </span>
);

export default ReferencePill;
