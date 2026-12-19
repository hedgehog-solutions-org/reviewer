import type { RefObject } from 'preact';
import { MATCHES, Match } from '@domain/search';
import Popover, { PopoverAlign, PopoverRole } from '@components/popover';
import MenuItem, { MenuItemKind } from '@components/popover/menu-item';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';

const NOTES: Readonly<Record<Match, string>> = {
  [Match.Exact]: 'searchMatchExact',
  [Match.Typos]: 'searchMatchTypos',
  [Match.Similar]: 'searchMatchSimilar',
  [Match.Broad]: 'searchMatchBroad',
  [Match.LongShot]: 'searchMatchLongShot',
};

interface Props {
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose(): void;
}

// WHY: how close a word must be: one of five, each with words it would find.
const MatchMenu = ({ anchorRef, onClose }: Props) => {
  const i18n = useTranslator();
  const { filters, filter } = useSearch();
  const title = i18n.t('searchMatchTitle');

  return (
    <Popover
      anchorRef={anchorRef}
      label={title}
      role={PopoverRole.Menu}
      align={PopoverAlign.End}
      className="browse__popover browse__popover--match"
      onClose={onClose}
    >
      <p className="popover__title" aria-hidden="true">{title}</p>

      {MATCHES.map((match) => (
        <MenuItem
          key={match}
          kind={MenuItemKind.Radio}
          label={i18n.t('searchMatch', { match })}
          note={i18n.t(NOTES[match])}
          checked={filters.match === match}
          className={`browse__match-${match}`}
          onChoose={() => {
            filter({ match });
            onClose();
          }}
        />
      ))}
    </Popover>
  );
};

export default MatchMenu;
