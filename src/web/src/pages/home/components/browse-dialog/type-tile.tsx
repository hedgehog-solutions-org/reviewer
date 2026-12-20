import { RecordType } from '@domain/book';
import AsteriskIcon from '@components/icons/asterisk';
import DocumentIcon from '@components/icons/document';
import GravestoneIcon from '@components/icons/gravestone';
import RingsIcon from '@components/icons/rings';

const ICONS = {
  [RecordType.Birth]: AsteriskIcon,
  [RecordType.Marriage]: RingsIcon,
  [RecordType.Death]: GravestoneIcon,
  [RecordType.Other]: DocumentIcon,
};

// WHY: the type of a record at a glance: a birth, a marriage, a death, or any other.
const TypeTile = ({ type }: { type: RecordType }) => {
  const Icon = ICONS[type];

  return (
    <span className={`browse__tile browse__tile--${type}`} aria-hidden="true">
      <Icon className="browse__tile-icon" />
    </span>
  );
};

export default TypeTile;
