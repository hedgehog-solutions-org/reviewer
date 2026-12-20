import {
  useCallback, useMemo, useRef, useState,
} from 'preact/hooks';
import { useTimer } from '@hooks/use-timer';
import { useTranslator } from '@i18n/provider';
import CaretPlace from '@platform/caret-place';
import copyText from '@platform/clipboard';
import type { Letters } from '@typings/letters-context';
import { useNotice } from '../notice';
import reportBug from '../services/report-bug';

export const COPIED_FOR = 3000;

interface Opened {
  readonly place: CaretPlace | null;
}

const useLettersValue = (): Letters => {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const openedRef = useRef<Opened | null>(null);
  const timer = useTimer();
  const { show } = useNotice();
  const i18n = useTranslator();

  const open = useCallback((next: Opened | null) => {
    openedRef.current = next;
    setOpened(next);
  }, []);

  const hide = useCallback(() => open(null), [open]);

  // WHY: the place typed in is taken as the table opens, before the table takes the focus.
  const toggle = useCallback(() => {
    open(openedRef.current ? null : { place: CaretPlace.ofFocus() });
  }, [open]);

  const copy = useCallback(async (letter: string) => {
    if (!await copyText(letter)) {
      show(i18n.t('lettersCopyFailed', { letter }), true);

      return;
    }

    setCopied(letter);
    timer.set(COPIED_FOR, () => setCopied(null));
  }, [show, i18n, timer]);

  // WHY: a field gone from the page, or one that takes no typing now, gets no letter: it is copied.
  const pick = useCallback((letter: string) => {
    const place = openedRef.current?.place ?? null;
    hide();

    if (!(place?.kept && place.insert(letter))) {
      copy(letter).catch(reportBug);
    }
  }, [hide, copy]);

  return useMemo(() => ({
    shown: opened !== null,
    place: opened?.place ?? null,
    copied,
    toggle,
    hide,
    pick,
  }), [opened, copied, toggle, hide, pick]);
};

export default useLettersValue;
