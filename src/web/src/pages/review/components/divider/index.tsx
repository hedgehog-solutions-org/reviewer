import type { RefObject } from 'preact';
import {
  useEffect, useRef, useState,
} from 'preact/hooks';
import { useApp } from '@contexts/app';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import { HALF, shareAt, shareLanded } from '../../models/split';

interface Props {
  readonly panesRef: RefObject<HTMLElement | null>;
  readonly scanRef: RefObject<HTMLElement | null>;
  onShare(share: number): void;
  onGrab(grabbed: boolean): void;
}

const Divider = ({
  panesRef, scanRef, onShare, onGrab,
}: Props) => {
  const i18n = useTranslator();
  const { saveSettings } = useApp();
  const [dragging, setDragging] = useState(false);
  const [saves, setSaves] = useState(0);
  const detachRef = useRef<(() => void) | null>(null);
  const savedRef = useRef(0);

  // WHY: measured after the panes were laid out with the new share, as the limits may change it.
  useEffect(() => {
    const panes = panesRef.current?.getBoundingClientRect().width;
    const scan = scanRef.current?.getBoundingClientRect().width;

    if (saves === savedRef.current || panes === undefined || scan === undefined) {
      return;
    }

    savedRef.current = saves;
    const split = shareLanded(scan, panes);

    if (split !== null) {
      saveSettings({ split });
    }
  }, [saves, panesRef, scanRef, saveSettings]);

  const halve = () => {
    onShare(HALF);
    setSaves((count) => count + 1);
  };

  useEffect(() => () => detachRef.current?.(), []);

  const onPointerDown = (event: PointerEvent) => {
    const divider = event.currentTarget as HTMLElement;
    const panes = panesRef.current;

    if (event.button !== 0 || !panes) {
      return;
    }

    // WHY: keeps the caret where it is in the transcript.
    event.preventDefault();
    const { left, width } = panes.getBoundingClientRect();
    const grip = event.clientX - divider.getBoundingClientRect().left;

    try {
      divider.setPointerCapture(event.pointerId);
    } catch {
      // WHY: the drag still works while the pointer is over the divider.
    }

    const move = (moved: PointerEvent) => {
      onShare(shareAt({
        pointerX: moved.clientX, grip, left, width,
      }));
    };

    const release = () => {
      detachRef.current?.();
      setDragging(false);
      onGrab(false);
      setSaves((count) => count + 1);
    };

    const detach = () => {
      divider.removeEventListener('pointermove', move);
      divider.removeEventListener('pointerup', release);
      divider.removeEventListener('pointercancel', release);
      detachRef.current = null;
    };

    divider.addEventListener('pointermove', move);
    divider.addEventListener('pointerup', release);
    divider.addEventListener('pointercancel', release);
    detachRef.current = detach;
    setDragging(true);
    onGrab(true);
  };

  return (
    <div
      className={dragging ? 'panes__divider panes__divider--dragging' : 'panes__divider'}
      {...tip(i18n.t('dividerTitle'))}
      onPointerDown={onPointerDown}
      onDblClick={halve}
    />
  );
};

export default Divider;
