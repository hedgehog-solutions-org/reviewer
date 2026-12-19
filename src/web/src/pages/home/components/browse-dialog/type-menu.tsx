import type { RefObject } from 'preact';
import { RecordType } from '@domain/book';
import { RECORD_TYPES } from '@domain/search';
import Popover, { PopoverRole } from '@components/popover';
import MenuItem, { MenuItemKind } from '@components/popover/menu-item';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import FilterWords from '@models/search/filter-words';
import TypeTile from './type-tile';

interface Props {
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose(): void;
}

// WHY: which types of record to find; with any ticked, books are not looked for (they have none).
const TypeMenu = ({ anchorRef, onClose }: Props) => {
  const i18n = useTranslator();
  const { filters, filter } = useSearch();
  const title = i18n.t('searchTypeTitle');

  const toggle = (type: RecordType) => filter({
    types: RECORD_TYPES.filter((one) => (one === type) !== filters.types.includes(one)),
  });

  return (
    <Popover
      anchorRef={anchorRef}
      label={title}
      role={PopoverRole.Menu}
      className="browse__popover browse__popover--type"
      onClose={onClose}
    >
      <p className="popover__title" aria-hidden="true">{title}</p>

      {RECORD_TYPES.map((type) => (
        <MenuItem
          key={type}
          kind={MenuItemKind.Checkbox}
          label={i18n.t(FilterWords.TYPES[type])}
          checked={filters.types.includes(type)}
          lead={<TypeTile type={type} />}
          {...(type === RecordType.Other ? { note: i18n.t('searchTypeOtherNote') } : {})}
          className={`browse__type-${type}`}
          onChoose={() => toggle(type)}
        />
      ))}
    </Popover>
  );
};

export default TypeMenu;
