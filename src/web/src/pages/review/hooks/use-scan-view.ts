import type { RefObject, TargetedPointerEvent, TargetedWheelEvent } from 'preact';
import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
} from 'preact/hooks';
import {
  type Size, type View, fit, noView, pan, wheelFactor, zoomAt,
} from '../models/scan-view';

export interface ScanViewControls {
  readonly view: View;
  readonly dragging: boolean;
  onImageLoad(image: Size): void;
  onWheel(event: TargetedWheelEvent<HTMLElement>): void;
  onPointerDown(event: TargetedPointerEvent<HTMLElement>): void;
  onDblClick(event: MouseEvent): void;
  zoomBy(factor: number): void;
  fitShown(): void;
}

const inBar = (event: Event): boolean => (
  event.target instanceof Element && event.target.closest('.scan__bar') !== null
);

const useScanView = (
  paneRef: RefObject<HTMLElement | null>,
  shown: boolean,
  share: number,
): ScanViewControls => {
  const [view, setViewState] = useState<View>(noView);
  const [dragging, setDragging] = useState(false);
  const viewRef = useRef(view);
  const shownRef = useRef(shown);
  const endDragRef = useRef<(() => void) | null>(null);

  useLayoutEffect(() => {
    shownRef.current = shown;
  }, [shown]);

  const setView = useCallback((next: View) => {
    viewRef.current = next;
    setViewState(next);
  }, []);

  const paneSize = useCallback((): DOMRect => (
    paneRef.current?.getBoundingClientRect() ?? new DOMRect()
  ), [paneRef]);

  const fitShown = useCallback(() => {
    const { width, height } = viewRef.current;

    if (shownRef.current && width > 0 && height > 0) {
      setView(fit({ width, height }, paneSize()));
    }
  }, [paneSize, setView]);

  useEffect(fitShown, [share, fitShown]);

  useEffect(() => {
    window.addEventListener('resize', fitShown);

    return () => window.removeEventListener('resize', fitShown);
  }, [fitShown]);

  const onDblClick = useCallback((event: MouseEvent) => {
    if (!inBar(event)) {
      fitShown();
    }
  }, [fitShown]);

  const zoomBy = useCallback((factor: number) => {
    if (!shownRef.current) {
      return;
    }

    const { width, height } = paneSize();
    setView(zoomAt(viewRef.current, { x: width / 2, y: height / 2 }, factor));
  }, [paneSize, setView]);

  useEffect(() => () => endDragRef.current?.(), []);

  const onImageLoad = useCallback((image: Size) => {
    const { width, height } = viewRef.current;

    if (image.width === width && image.height === height) {
      return;
    }

    setView(fit(image, paneSize()));
  }, [paneSize, setView]);

  const onWheel = useCallback((event: TargetedWheelEvent<HTMLElement>) => {
    event.preventDefault();

    if (!shownRef.current) {
      return;
    }

    const pane = paneSize();
    const point = { x: event.clientX - pane.left, y: event.clientY - pane.top };
    setView(zoomAt(viewRef.current, point, wheelFactor(event.deltaY)));
  }, [paneSize, setView]);

  const onPointerDown = useCallback((event: TargetedPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || inBar(event)) {
      return;
    }

    // WHY: keeps the caret where it is in the transcript.
    event.preventDefault();
    const pane = event.currentTarget;
    const origin = viewRef.current;
    setDragging(true);
    pane.setPointerCapture(event.pointerId);

    const move = (moved: PointerEvent) => {
      setView(pan(origin, moved.clientX - event.clientX, moved.clientY - event.clientY));
    };

    const end = () => {
      setDragging(false);
      pane.removeEventListener('pointermove', move);
      pane.removeEventListener('pointerup', end);
      pane.removeEventListener('pointercancel', end);
      endDragRef.current = null;
    };

    pane.addEventListener('pointermove', move);
    pane.addEventListener('pointerup', end);
    pane.addEventListener('pointercancel', end);
    endDragRef.current = end;
  }, [setView]);

  return {
    view, dragging, onImageLoad, onWheel, onPointerDown, onDblClick, zoomBy, fitShown,
  };
};

export default useScanView;
