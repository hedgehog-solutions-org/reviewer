import type { RefObject } from 'preact';
import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import { CommitFocus } from '@contexts/commit';
import type { CommitSheet } from '@typings/commit-context';

const FOLD = 'fold';

interface FocusPlace {
  readonly key: string;
  readonly action: string;
  readonly after: readonly string[];
}

interface Needs {
  readonly sheet: CommitSheet;
  readonly listRef: RefObject<HTMLUListElement | null>;
  readonly closeRef: RefObject<HTMLButtonElement | null>;
}

const quoted = (value: string) => value.replace(/["\\]/g, '\\$&');

// WHY: cards come and go with each answer; the focus follows a card's key and action across them.
const cardIn = (box: HTMLElement, key: string) => box.querySelector(`[data-item="${quoted(key)}"]`);

const enabledIn = (box: HTMLElement, key: string, action?: string): HTMLElement | null => {
  const selector = action === undefined ? 'button:enabled' : `button[data-action="${quoted(action)}"]:enabled`;

  return cardIn(box, key)?.querySelector<HTMLElement>(selector) ?? null;
};

const keysIn = (box: HTMLElement): string[] => Array.from(box.querySelectorAll<HTMLElement>('[data-item]'))
  .map((card) => card.dataset.item ?? '');

const useCommitFocus = ({ sheet, listRef, closeRef }: Needs): void => {
  const placeRef = useRef<FocusPlace | null>(null);
  const insideRef = useRef(false);

  const home = useCallback(() => {
    const list = listRef.current;
    (list && !list.hidden ? list : closeRef.current)?.focus({ preventScroll: true });
  }, [listRef, closeRef]);

  const boxOf = useCallback(() => closeRef.current?.closest<HTMLElement>('.commit') ?? null, [closeRef]);

  useLayoutEffect(() => {
    const box = boxOf();

    if (!box) {
      return undefined;
    }

    const into = (event: FocusEvent) => {
      insideRef.current = true;
      const target = event.target instanceof Element ? event.target : null;
      const button = target?.closest<HTMLElement>('button[data-action]');
      const key = button?.closest<HTMLElement>('[data-item]')?.dataset.item;
      const action = button?.dataset.action;

      if (target?.closest('.commit__fold')) {
        placeRef.current = { key: FOLD, action: FOLD, after: [] };
      } else if (key === undefined || action === undefined) {
        placeRef.current = null;
      } else {
        const keys = keysIn(box);
        placeRef.current = { key, action, after: keys.slice(keys.indexOf(key) + 1) };
      }
    };

    const out = (event: FocusEvent) => {
      const to = event.relatedTarget;

      if (to instanceof Node && !box.contains(to)) {
        insideRef.current = false;
      }
    };

    box.addEventListener('focusin', into);
    box.addEventListener('focusout', out);

    return () => {
      box.removeEventListener('focusin', into);
      box.removeEventListener('focusout', out);
    };
  }, [boxOf]);

  const { focus } = sheet;

  useLayoutEffect(() => {
    const box = boxOf();

    if (!box || focus.target === CommitFocus.None) {
      return;
    }

    if (focus.target === CommitFocus.Home) {
      home();

      return;
    }

    const card = cardIn(box, focus.key);

    if (focus.target === CommitFocus.Card) {
      card?.scrollIntoView({ block: 'nearest' });
    }

    const action = focus.target === CommitFocus.Action ? focus.action ?? undefined : undefined;
    enabledIn(box, focus.key, action)?.focus({ preventScroll: true });
  }, [boxOf, focus, home]);

  const busyRef = useRef(sheet.busy);

  useLayoutEffect(() => {
    const box = boxOf();
    const fell = busyRef.current && !sheet.busy;
    busyRef.current = sheet.busy;
    // WHY: a form opened from here gives the focus back to a control still disabled, so it is lost.
    const lost = fell && !document.activeElement?.closest('[role="dialog"]');

    if (!box || !(insideRef.current || lost) || box.contains(document.activeElement)) {
      return;
    }

    const place = placeRef.current;
    let target = place ? enabledIn(box, place.key, place.action) : null;

    if (place?.key === FOLD) {
      target = box.querySelector<HTMLElement>('.commit__fold');
    }

    const keys = keysIn(box);

    if (!target && place && !keys.includes(place.key)) {
      const next = place.after.find((key) => keys.includes(key));
      target = next === undefined ? null : enabledIn(box, next);
    }

    if (target) {
      target.focus({ preventScroll: true });
    } else {
      home();
    }
  });
};

export default useCommitFocus;
