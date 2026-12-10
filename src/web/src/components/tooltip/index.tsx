import { createPortal } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import whenSettled from '@hooks/when-settled';
import placeTip, { type TipPlace } from './tip-place';
import TipTriggers, { TOOLTIP_ID } from './tip-triggers';

interface Shown {
  readonly trigger: HTMLElement;
  readonly text: string;
  readonly place: TipPlace | null;
  readonly entered: boolean;
  readonly leaving: boolean;
  readonly moved: number;
}

const viewport = () => {
  const { clientWidth: width, clientHeight: height } = document.documentElement;

  return { width, height };
};

const samePlace = (one: TipPlace | null, other: TipPlace) => (
  one?.side === other.side && one.left === other.left && one.top === other.top
);

const shownTo = (was: Shown | null, trigger: HTMLElement, text: string): Shown => (
  was?.trigger === trigger
    ? { ...was, text, leaving: false }
    : {
      trigger, text, place: null, entered: false, leaving: false, moved: 0,
    }
);

// WHY: the page's one tooltip, for every element that carries a tip (./tip), mounted once.
const Tooltip = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const trigger = shown?.trigger;
  const text = shown?.text;
  const moved = shown?.moved;
  const placed = Boolean(shown?.place);
  const entered = shown?.entered ?? false;
  const leaving = shown?.leaving ?? false;

  useLayoutEffect(() => new TipTriggers({
    show: (to, words) => setShown((was) => shownTo(was, to, words)),
    follow: () => setShown((was) => was && { ...was, moved: was.moved + 1 }),
    // WHY: a tip that went before it was ever drawn is not drawn to fade out.
    hide: () => setShown((was) => (was?.entered ? { ...was, leaving: true } : null)),
  }, () => ref.current).listen(), []);

  // WHY: its size is known only once its words are drawn, hidden until it is placed.
  useLayoutEffect(() => {
    const element = ref.current;

    if (!element || !trigger) {
      return;
    }

    const size = element.getBoundingClientRect();
    const place = placeTip(trigger.getBoundingClientRect(), size, viewport());

    setShown((was) => (
      was?.trigger === trigger && !samePlace(was.place, place) ? { ...was, place } : was
    ));
  }, [trigger, text, moved]);

  // WHY: drawn once where its fade starts, so the class that shows it eases in from there.
  useLayoutEffect(() => {
    const element = ref.current;

    if (!element || !placed || entered) {
      return;
    }

    element.getBoundingClientRect();
    setShown((was) => was && { ...was, entered: true });
  }, [placed, entered]);

  useLayoutEffect(() => {
    if (!leaving) {
      return undefined;
    }

    return whenSettled(ref.current, () => setShown(null));
  }, [leaving]);

  if (!shown) {
    return null;
  }

  const { place } = shown;

  const classes = ['tooltip', place && `tooltip--${place.side}`, entered && !leaving && 'tooltip--on',
    leaving && 'tooltip--leaving'].filter(Boolean).join(' ');

  // WHY: as a dialog, it sits in <body>, so it is drawn over every dialog.
  return createPortal(
    <div
      ref={ref}
      id={TOOLTIP_ID}
      className={classes}
      role="tooltip"
      style={place ? { left: `${place.left}px`, top: `${place.top}px` } : undefined}
    >
      {shown.text}
    </div>,
    document.body,
  );
};

export default Tooltip;
