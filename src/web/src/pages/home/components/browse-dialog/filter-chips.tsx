import Chip from '@components/chip';
import ArchiveBoxIcon from '@components/icons/archive-box';
import CalendarIcon from '@components/icons/calendar';
import CloudIcon from '@components/icons/cloud';
import GlobeIcon from '@components/icons/globe';
import LayersIcon from '@components/icons/layers';
import MonitorIcon from '@components/icons/monitor';
import PinIcon from '@components/icons/pin';
import { PopoverRole } from '@components/popover';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import FilterWords from '@models/search/filter-words';
import { FilterPopover, type PopoverAnchors } from './popover-anchors';

interface Props {
  open: FilterPopover | null;
  anchors: PopoverAnchors;
  onToggle(popover: FilterPopover): void;
}

// WHY: the filters under the field; one that is set says its value, and a cross clears it.
const FilterChips = ({ open, anchors, onToggle }: Props) => {
  const i18n = useTranslator();

  const {
    places, chosen, filters, filtered, busy, choose, filter, clearFilters,
  } = useSearch();

  const words = new FilterWords(i18n);
  const only = chosen.length === 1 ? places.find((place) => place.id === chosen[0]) : undefined;
  const OnlyIcon = only?.local ? MonitorIcon : CloudIcon;
  const WhereIcon = only ? OnlyIcon : GlobeIcon;

  const chip = (popover: FilterPopover, value: string | null) => ({
    value,
    open: open === popover,
    buttonRef: anchors[popover],
    disabled: busy,
    className: `browse__chip browse__chip--${popover}`,
    clearLabel: i18n.t('searchClearChip', { value: value ?? '' }),
    onToggle: () => onToggle(popover),
  });

  return (
    <div className="browse__chips">
      <Chip
        {...chip(FilterPopover.Where, FilterWords.places(chosen, places))}
        icon={<WhereIcon className="chip__glyph" />}
        label={i18n.t('searchAllPlaces')}
        popup={PopoverRole.Menu}
        onClear={() => choose([])}
      />

      <Chip
        {...chip(FilterPopover.Type, words.types(filters.types))}
        icon={<LayersIcon className="chip__glyph" />}
        label={i18n.t('searchAnyType')}
        popup={PopoverRole.Menu}
        onClear={() => filter({ types: [] })}
      />

      <Chip
        {...chip(FilterPopover.Years, words.years(filters))}
        icon={<CalendarIcon className="chip__glyph" />}
        label={i18n.t('searchAnyYear')}
        popup={PopoverRole.Dialog}
        onClear={() => filter({ yearFrom: null, yearTo: null })}
      />

      <Chip
        {...chip(FilterPopover.Place, FilterWords.place(filters))}
        icon={<PinIcon className="chip__glyph" />}
        label={i18n.t('searchAnyPlace')}
        popup={PopoverRole.Dialog}
        onClear={() => filter({ place: '' })}
      />

      <Chip
        {...chip(FilterPopover.Archive, FilterWords.archive(filters))}
        icon={<ArchiveBoxIcon className="chip__glyph" />}
        label={i18n.t('searchAnyArchive')}
        popup={PopoverRole.Dialog}
        onClear={() => filter({ archive: '', reference: '' })}
      />

      {filtered && (
        <button className="browse__clear-filters" type="button" disabled={busy} onClick={clearFilters}>
          {i18n.t('searchClearFilters')}
        </button>
      )}
    </div>
  );
};

export default FilterChips;
