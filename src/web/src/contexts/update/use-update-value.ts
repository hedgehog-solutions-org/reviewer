import {
  useCallback, useEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import { UpdateStatus } from '@domain/update';
import dialogStack from '@hooks/dialog-stack';
import { useTimer } from '@hooks/use-timer';
import type { Answer } from '@api/answer';
import UpdateModel from '@models/update/update-model';
import type { UpdateState } from '@typings/update';
import { Page, useApp } from '../app';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import type { Update } from './update-context';
import useRestart from './use-restart';

const POLL_MS = 500;
const RETRY_MS = 1000;

const useUpdateValue = (): Update => {
  const { update: api } = useServices();
  const { state: app, page, openExternal } = useApp();
  const [state, setState] = useState<UpdateState | null>(null);
  const [shown, setShown] = useState(false);
  const [waiting, setWaiting] = useState(false);
  // WHY: counters, so a wait or a poll is tried again even when nothing else changed.
  const [tries, setTries] = useState(0);
  const [polls, setPolls] = useState(0);
  const retry = useTimer();
  const poll = useTimer();
  const { run: check } = useRequest(() => api.check());
  const { run: get } = useRequest(() => api.get());
  const { run: skipVersion } = useRequest((version: string) => api.skip(version));
  const { run: download } = useRequest(() => api.download());
  const { run: stop } = useRequest(() => api.cancel());
  const status = state?.status;
  const { restarting, restart } = useRestart();
  // WHY: a cancel the server could not take in time still means: do not restart.
  const cancelledRef = useRef(false);

  const take = useCallback((answer: Answer<UpdateState> | null) => {
    if (answer?.ok) {
      setState(answer.data);
    }
  }, []);

  useEffect(() => {
    if (!app.updates) {
      return;
    }

    check().then((answer) => {
      if (answer?.ok) {
        setState(answer.data);
        setWaiting(UpdateModel.offered(answer.data));
      }
    }).catch(reportBug);
  }, [app.updates, check]);

  // WHY: the offer opens over no dialog and no review: it waits for the home screen.
  useEffect(() => {
    if (!waiting) {
      return;
    }

    const offer = () => {
      setWaiting(false);
      setShown(true);
    };

    if (page !== Page.Home || !dialogStack.openIfFree(offer)) {
      retry.set(RETRY_MS, () => setTries((count) => count + 1));
    }
  }, [waiting, page, tries, retry]);

  useEffect(() => {
    if (status !== UpdateStatus.Downloading && status !== UpdateStatus.Installing) {
      return;
    }

    poll.set(POLL_MS, () => {
      get().then(take).catch(reportBug).finally(() => setPolls((count) => count + 1));
    });
  }, [status, polls, poll, get, take]);

  const statusRef = useRef(status);

  // WHY: it restarts by itself only as it becomes ready, in its open dialog on the home screen.
  useEffect(() => {
    const became = status === UpdateStatus.Ready && statusRef.current !== UpdateStatus.Ready;
    statusRef.current = status;

    if (became && shown && page === Page.Home && !cancelledRef.current) {
      restart();
    }
  }, [status, shown, page, restart]);

  const open = useCallback(() => setShown(true), []);

  const later = useCallback(() => {
    setWaiting(false);
    setShown(false);
  }, []);

  const version = state?.release?.version;

  const skip = useCallback(() => {
    if (!version) {
      return;
    }

    setShown(false);
    skipVersion(version).then(take).catch(reportBug);
  }, [version, skipVersion, take]);

  const install = useCallback(() => {
    cancelledRef.current = false;
    download().then((answer) => (answer?.ok ? take(answer) : get().then(take))).catch(reportBug);
  }, [download, get, take]);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    stop().then(take).catch(reportBug);
  }, [stop, take]);

  const releasePage = state?.release?.page;

  const openPage = useCallback(() => {
    if (releasePage) {
      openExternal(releasePage);
    }
  }, [releasePage, openExternal]);

  return useMemo(() => ({
    state,
    newer: UpdateModel.newer(state),
    shown,
    restarting,
    open,
    later,
    skip,
    install,
    cancel,
    restart,
    openPage,
  }), [state, shown, restarting, open, later, skip, install, cancel, restart, openPage]);
};

export default useUpdateValue;
