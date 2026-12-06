import {
  useCallback, useEffect, useLayoutEffect, useRef, useState,
} from 'preact/hooks';
import type { SyncView } from '@typings/sync';
import { useTimer } from '@hooks/use-timer';
import reportBug from '../services/report-bug';
import CheckSchedule, { CheckMoment } from './check-schedule';
import SyncPauses from './sync-pauses';

interface Watched {
  readonly view: SyncView | null;
  readonly opened: number;
  ask(): Promise<void>;
  busy(): boolean;
}

const useWatch = ({
  view, opened, ask, busy,
}: Watched): void => {
  const watching = view !== null && SyncPauses.askable(view);
  const timer = useTimer();
  const [schedule] = useState(() => new CheckSchedule());
  const lastRef = useRef<number | null>(null);
  const askingRef = useRef(false);
  const watchingRef = useRef(watching);
  const askRef = useRef(ask);
  const busyRef = useRef(busy);

  useLayoutEffect(() => {
    watchingRef.current = watching;
    askRef.current = ask;
    busyRef.current = busy;
  });

  // WHY: the listeners go a frame after the page; until then they must not ask for it.
  useLayoutEffect(() => () => {
    watchingRef.current = false;
  }, []);

  const considerRef = useRef<(moment: CheckMoment) => void>(() => {});

  const plan = useCallback(() => {
    timer.set(
      schedule.nextDelay(Date.now(), lastRef.current),
      () => considerRef.current(CheckMoment.Tick),
    );
  }, [timer, schedule]);

  const consider = useCallback((moment: CheckMoment) => {
    if (!watchingRef.current) {
      return;
    }

    const now = Date.now();

    const due = !askingRef.current && schedule.due({
      moment,
      now,
      last: lastRef.current,
      visible: document.visibilityState === 'visible',
      busy: busyRef.current(),
    });

    if (due) {
      lastRef.current = now;
      askingRef.current = true;

      askRef.current().catch(reportBug).finally(() => {
        askingRef.current = false;
      });
    }

    if (due || moment === CheckMoment.Tick) {
      plan();
    }
  }, [schedule, plan]);

  useLayoutEffect(() => {
    considerRef.current = consider;
  });

  useEffect(() => {
    if (opened === 0) {
      return;
    }

    lastRef.current = Date.now();

    if (watchingRef.current) {
      plan();
    }
  }, [opened, plan]);

  useEffect(() => {
    if (!watching) {
      return undefined;
    }

    const onReturn = () => consider(CheckMoment.Return);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        onReturn();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onReturn);
    plan();

    return () => {
      timer.clear();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onReturn);
    };
  }, [watching, consider, plan, timer]);
};

export default useWatch;
