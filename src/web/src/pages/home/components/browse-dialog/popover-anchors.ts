import type { RefObject } from 'preact';
import { useRef } from 'preact/hooks';

// WHY: the controls of the dialog that each open a popover under them, one at a time.
export enum FilterPopover {
  Match = 'match',
  Where = 'where',
  Type = 'type',
  Years = 'years',
  Place = 'place',
  Archive = 'archive',
}

export type PopoverAnchors = Readonly<Record<FilterPopover, RefObject<HTMLButtonElement | null>>>;

const usePopoverAnchors = (): PopoverAnchors => {
  const match = useRef<HTMLButtonElement>(null);
  const where = useRef<HTMLButtonElement>(null);
  const type = useRef<HTMLButtonElement>(null);
  const years = useRef<HTMLButtonElement>(null);
  const place = useRef<HTMLButtonElement>(null);
  const archive = useRef<HTMLButtonElement>(null);

  return {
    [FilterPopover.Match]: match,
    [FilterPopover.Where]: where,
    [FilterPopover.Type]: type,
    [FilterPopover.Years]: years,
    [FilterPopover.Place]: place,
    [FilterPopover.Archive]: archive,
  };
};

export default usePopoverAnchors;
