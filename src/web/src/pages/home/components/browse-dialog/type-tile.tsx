import { RecordType } from '@domain/book';
import Asterisk from '@components/icons/asterisk';
import Document from '@components/icons/document';
import Gravestone from '@components/icons/gravestone';
import Rings from '@components/icons/rings';

const ICONS = {
  [RecordType.Birth]: Asterisk,
  [RecordType.Marriage]: Rings,
  [RecordType.Death]: Gravestone,
  [RecordType.Other]: Document,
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
