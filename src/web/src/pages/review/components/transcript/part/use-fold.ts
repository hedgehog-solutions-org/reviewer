import type { RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import whenSettled from '@hooks/when-settled';

export enum Fold {
  In = 'folding',
  Out = 'unfolding',
}

interface Motion {
  readonly open: boolean;
  readonly selected: number;
}

interface Sight {
  readonly headTop: number;
  readonly from: number;
  readonly skipped: number;
  readonly room: number;
}

interface PartFold {
  readonly headRef: RefObject<HTMLDivElement | null>;
  readonly bodyRef: RefObject<HTMLDivElement | null>;
  readonly fold: Fold | null;
  toggle(): void;
}

const ROOM = '--part-room';
const SKIPPED = '--part-skipped';

// WHY: a part can be many screens long: only what is in sight folds, from where it is scrolled to.
const sightOf = (head: HTMLElement, body: HTMLElement | null): Sight => {
  const above = head.getBoundingClientRect();
  const within = body?.getBoundingClientRect();
  const around = head.closest('.transcript')?.getBoundingClientRect();

  if (!within || !around) {
    return {
      headTop: above.top, from: above.bottom, skipped: 0, room: 0,
    };
  }

  const from = Math.max(within.top, above.bottom);

  return {
    headTop: above.top,
    from,
    skipped: from - within.top,
    room: Math.max(0, Math.min(within.bottom, around.bottom) - from),
  };
};

// WHY: only the heading's own toggle moves; a part opened to show a record is there at once.
const useFold = (open: boolean, selected: number, onToggle: () => void): PartFold => {
  const headRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const sightRef = useRef<Sight | null>(null);
  const [motion, setMotion] = useState<Motion | null>(null);
  // WHY: a record chosen or shown meanwhile is scrolled to, which the fold's cap would misplace.
  const moving = motion !== null && motion.open === open && motion.selected === selected;
  const folding = moving && !open;

  useLayoutEffect(() => {
    const head = headRef.current;
    const records = bodyRef.current?.querySelector<HTMLElement>('.part__records');
    const transcript = head?.closest('.transcript');
    const sight = sightRef.current;

    if (!moving) {
      setMotion(null);
      sightRef.current = null;

      // WHY: the part is gone and what follows moved up: the heading stays where it was on screen.
      if (!open && head && transcript && sight) {
        transcript.scrollTop += head.getBoundingClientRect().top - sight.headTop;
      }

      return undefined;
    }

    // WHY: the records are not scrolled: WebKit can keep that scroll for a later unfold, cut off.
    if (folding && records && sight) {
      records.style.setProperty(ROOM, `${sight.room}px`);
      records.style.setProperty(SKIPPED, `${sight.skipped}px`);
    }

    let settled = false;

    const stop = whenSettled(bodyRef.current, () => {
      settled = true;
      setMotion(null);
    });

    // WHY: what was scrolled past is cut off as the fold starts: what is in sight stays in place.
    if (folding && !settled && transcript && records && sight) {
      sightRef.current = null;
      transcript.scrollTop += records.getBoundingClientRect().top - sight.from;
    }

    return () => {
      stop();

      if (records) {
        records.style.removeProperty(ROOM);
        records.style.removeProperty(SKIPPED);
      }
    };
  }, [moving, folding, open]);

  const toggle = () => {
    const head = headRef.current;
    sightRef.current = open && head ? sightOf(head, bodyRef.current) : null;
    setMotion({ open: !open, selected });
    onToggle();
  };

  let fold: Fold | null = null;

  if (moving) {
    fold = open ? Fold.Out : Fold.In;
  }

  return {
    headRef, bodyRef, fold, toggle,
  };
};

export default useFold;
