import type { RefObject } from 'preact';
import CloudIcon from '@components/icons/cloud';
import GlobeIcon from '@components/icons/globe';
import MonitorIcon from '@components/icons/monitor';
import Popover, { PopoverRole } from '@components/popover';
import MenuItem, { MenuItemKind } from '@components/popover/menu-item';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';

interface Props {
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose(): void;
}

// WHY: where to look: every place, or those ticked; none ticked is every place again.
const WhereMenu = ({ anchorRef, onClose }: Props) => {
  const i18n = useTranslator();
  const { places, chosen, choose } = useSearch();
  const title = i18n.t('searchPlacesTitle');
  const ids = places.map((place) => place.id);
  const ticked = chosen.length === 0 ? ids : chosen;
  const counted = places.filter((place) => place.found !== null);
  const sum = counted.reduce((count, place) => count + (place.found ?? 0), 0);
  const total = counted.length > 0 ? sum : null;

  const toggle = (id: string) => {
    const next = ids.filter((one) => (one === id ? !ticked.includes(id) : ticked.includes(one)));
    choose(next.length === ids.length ? [] : next);
  };

  return (
    <Popover
      anchorRef={anchorRef}
      label={title}
      role={PopoverRole.Menu}
      className="browse__popover browse__popover--where"
      onClose={onClose}
    >
      <p className="popover__title" aria-hidden="true">{title}</p>

      <MenuItem
        kind={MenuItemKind.Checkbox}
        label={i18n.t('searchAllPlaces')}
        checked={chosen.length === 0}
        lead={<GlobeIcon className="popover__icon" />}
        count={total}
        className="popover__item--all browse__where-all"
        onChoose={() => choose([])}
      />

      {places.map((place) => {
        const Icon = place.local ? MonitorIcon : CloudIcon;

        return (
          <MenuItem
            key={place.id}
            kind={MenuItemKind.Checkbox}
            label={place.name}
            checked={ticked.includes(place.id)}
            lead={<Icon className="popover__icon" />}
            count={place.found}
            className="browse__where-place"
            onChoose={() => toggle(place.id)}
          />
        );
      })}
    </Popover>
  );
};

export default WhereMenu;
