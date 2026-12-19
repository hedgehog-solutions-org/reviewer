import type { RefObject } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import PLAIN_TEXT from '@components/plain-text';
import Popover, { PopoverRole } from '@components/popover';
import MenuItem, { MenuItemKind } from '@components/popover/menu-item';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';

interface Props {
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose(): void;
}

// WHY: any archive or one the places searched have, and a part of the reference, in any archive.
const ArchivePopover = ({ anchorRef, onClose }: Props) => {
  const i18n = useTranslator();

  const {
    filters, filter, filterSoon, archiveChoices,
  } = useSearch();

  const [reference, setReference] = useState(filters.reference);
  const title = i18n.t('searchArchiveTitle');
  const { open, close } = archiveChoices;

  // WHY: the list is asked for once as the popover opens, of the places searched then.
  useLayoutEffect(() => {
    open();

    return close;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Popover
      anchorRef={anchorRef}
      label={title}
      role={PopoverRole.Dialog}
      className="browse__popover browse__popover--archive"
      onClose={onClose}
    >
      <p className="popover__title" aria-hidden="true">{title}</p>

      <div className="popover__list" role="menu" aria-label={title} aria-busy={archiveChoices.loading}>
        <MenuItem
          kind={MenuItemKind.Radio}
          label={i18n.t('searchAnyArchive')}
          checked={filters.archive === ''}
          className="browse__archive-any"
          onChoose={() => filter({ archive: '' })}
        />

        {archiveChoices.choices.map((choice) => (
          <MenuItem
            key={choice.name}
            kind={MenuItemKind.Radio}
            label={choice.name}
            count={choice.books}
            checked={filters.archive === choice.name}
            className="browse__archive-choice"
            onChoose={() => filter({ archive: choice.name })}
          />
        ))}
      </div>

      <label className="popover__field popover__field--apart" htmlFor="browse-reference">
        <span className="popover__caption">{i18n.t('searchReferenceHas')}</span>

        <input
          id="browse-reference"
          className="popover__input browse__reference-field"
          type="search"
          {...PLAIN_TEXT}
          autoComplete="off"
          placeholder={i18n.t('searchReferenceField')}
          value={reference}
          onInput={(event) => {
            setReference(event.currentTarget.value);
            filterSoon({ reference: event.currentTarget.value });
          }}
        />
      </label>
    </Popover>
  );
};

export default ArchivePopover;
