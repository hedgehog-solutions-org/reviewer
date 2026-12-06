import {
  useCallback, useEffect, useLayoutEffect, useRef,
} from 'preact/hooks';
import type { Place } from '@typings/app';
import { useTimer } from '@hooks/use-timer';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';

const SETTLE = 600;

export type SendPosition = () => Promise<void>;

const usePosition = (
  book: string | undefined,
  record: string | undefined,
): SendPosition => {
  const { app } = useServices();
  const { run: save } = useRequest((place: Place) => app.savePosition(place));
  const timer = useTimer();
  const placeRef = useRef<Place | null>(null);
  const sentRef = useRef('');

  useLayoutEffect(() => {
    placeRef.current = book !== undefined && record !== undefined ? { book, record } : null;
  }, [book, record]);

  const send = useCallback(async () => {
    timer.clear();
    const place = placeRef.current;

    if (!place) {
      return;
    }

    const key = JSON.stringify(place);

    if (key === sentRef.current) {
      return;
    }

    sentRef.current = key;
    await save(place);
  }, [timer, save]);

  useEffect(() => {
    if (record === undefined) {
      return;
    }

    timer.set(SETTLE, () => {
      send().catch(reportBug);
    });
  }, [book, record, timer, send]);

  return send;
};

export default usePosition;
