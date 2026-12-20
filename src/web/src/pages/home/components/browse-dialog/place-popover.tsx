import type { RefObject } from 'preact';
import { useLayoutEffect } from 'preact/hooks';
import PinIcon from '@components/icons/pin';
import PLAIN_TEXT from '@components/plain-text';
import Popover, { PopoverRole } from '@components/popover';
import MenuItem, { MenuItemKind } from '@components/popover/menu-item';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import FilterWords from '@models/search/filter-words';
import TermMarks from '@models/search/term-marks';
import { Pieces } from './marked-value';

interface Props {
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose(): void;
}

// WHY: the places of the books searched, narrowed as one types; one chosen is the whole text.
const PlacePopover = ({ anchorRef, onClose }: Props) => {
  const i18n = useTranslator();
  const { filters, filter, placeChoices } = useSearch();
  const title = i18n.t('searchPlaceTitle');
  const { open, close } = placeChoices;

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
      className="browse__popover browse__popover--place"
      onClose={onClose}
    >
      <p className="popover__title" aria-hidden="true">{title}</p>

      <input
        className="popover__input browse__place-field"
        type="search"
        {...PLAIN_TEXT}
        autoComplete="off"
        placeholder={i18n.t('searchPlaceField')}
        aria-label={i18n.t('searchPlaceField')}
        value={placeChoices.text}
        onInput={(event) => placeChoices.type(event.currentTarget.value)}
      />

      <div className="popover__list" role="menu" aria-label={title} aria-busy={placeChoices.loading}>
        {placeChoices.choices.map((choice) => {
          const { settlement, rest } = FilterWords.placeName(choice.name);

          return (
            <MenuItem
              key={choice.name}
              kind={MenuItemKind.Radio}
              label={choice.name}
              name={<Pieces pieces={TermMarks.pieces(settlement, placeChoices.terms)} />}
              note={rest}
              count={choice.books}
              checked={filters.place === choice.name}
              lead={<PinIcon className="popover__icon" />}
              className="browse__place-choice"
              onChoose={() => {
                filter({ place: choice.name });
                onClose();
              }}
            />
          );
        })}
      </div>

      <p className="popover__note">{i18n.t('searchPlaceNote')}</p>
    </Popover>
  );
};

export default PlacePopover;
