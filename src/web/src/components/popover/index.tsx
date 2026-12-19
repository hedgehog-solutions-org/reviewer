import type { ComponentChildren, RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import dialogStack from '@hooks/dialog-stack';
import { FOCUSABLE, cycleFocus } from '../dialog/focus-cycle';
import { firstFocus, moveFocus } from './popover-focus';

export enum PopoverRole {
  Menu = 'menu',
  Dialog = 'dialog',
}

export enum PopoverAlign {
  Start = 'start',
  End = 'end',
}

interface Props {
  anchorRef: RefObject<HTMLElement | null>;
  label: string;
  role: PopoverRole;
  align?: PopoverAlign;
  className?: string;
  onClose(): void;
  children: ComponentChildren;
}

const GAP = 6;
const MARGIN = 12;

// WHY: under its anchor, within the box it is drawn in: aligned on its start, or on its end.
const placeOf = (root: HTMLElement, anchor: HTMLElement, align: PopoverAlign) => {
  const box = (root.offsetParent ?? document.body).getBoundingClientRect();
  const at = anchor.getBoundingClientRect();
  const width = root.offsetWidth;
  const left = align === PopoverAlign.End ? at.right - box.left - width : at.left - box.left;

  return {
    left: `${Math.max(MARGIN, Math.min(left, box.width - width - MARGIN))}px`,
    top: `${at.bottom - box.top + GAP}px`,
  };
};

// WHY: it joins the dialogs' stack: Escape and the keys are its own, the dialog under it stays.
const Popover = ({
  anchorRef, label, role, align = PopoverAlign.Start, className, onClose, children,
}: Props) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);

  useLayoutEffect(() => {
    closeRef.current = onClose;
  });

  useLayoutEffect(() => {
    const root = rootRef.current;
    const anchor = anchorRef.current;

    if (!root || !anchor) {
      return undefined;
    }

    const place = () => {
      Object.assign(root.style, placeOf(root, anchor, align));
    };

    place();
    firstFocus(root)?.focus({ preventScroll: true });
    // WHY: a window resized moves its anchor; a list that grows or shrinks changes its own width.
    const resized = new ResizeObserver(place);
    resized.observe(root);
    window.addEventListener('resize', place);

    const back = () => {
      closeRef.current();
      anchor.focus({ preventScroll: true });
    };

    const leave = dialogStack.join({
      root: () => rootRef.current,
      cancel: back,
      forceCancel: () => closeRef.current(),
      cycle: (event) => cycleFocus(root, event),
      key: (event) => moveFocus(root, event),
    });

    // WHY: a press on its anchor is the anchor's own: it closes the popover by its click.
    const pressed = (event: MouseEvent) => {
      const { target } = event;

      if (!(target instanceof Element) || root.contains(target) || anchor.contains(target)) {
        return;
      }

      back();

      // WHY: a press on what takes no focus would take it from the anchor it was given back to.
      if (!target.closest(FOCUSABLE)) {
        event.preventDefault();
      }
    };

    document.addEventListener('mousedown', pressed, true);

    return () => {
      // WHY: a choice that closes the popover leaves the focus on its anchor, not on the page.
      if (root.contains(document.activeElement)) {
        anchor.focus({ preventScroll: true });
      }

      leave();
      document.removeEventListener('mousedown', pressed, true);
      window.removeEventListener('resize', place);
      resized.disconnect();
    };
  }, [anchorRef, align]);

  return (
    <div
      ref={rootRef}
      className={['popover', className].filter(Boolean).join(' ')}
      role={role}
      aria-label={label}
    >
      {children}
    </div>
  );
};

export default Popover;
