import ArchivePopover from './archive-popover';
import MatchMenu from './match-menu';
import PlacePopover from './place-popover';
import { FilterPopover, type PopoverAnchors } from './popover-anchors';
import TypeMenu from './type-menu';
import WhereMenu from './where-menu';
import YearsPopover from './years-popover';

const POPOVERS = {
  [FilterPopover.Match]: MatchMenu,
  [FilterPopover.Where]: WhereMenu,
  [FilterPopover.Type]: TypeMenu,
  [FilterPopover.Years]: YearsPopover,
  [FilterPopover.Place]: PlacePopover,
  [FilterPopover.Archive]: ArchivePopover,
};

interface Props {
  open: FilterPopover;
  anchors: PopoverAnchors;
  onClose(): void;
}

// WHY: the one popover open, under the control that opened it.
const FilterPopovers = ({ open, anchors, onClose }: Props) => {
  const Shown = POPOVERS[open];

  return <Shown anchorRef={anchors[open]} onClose={onClose} />;
};

export default FilterPopovers;
