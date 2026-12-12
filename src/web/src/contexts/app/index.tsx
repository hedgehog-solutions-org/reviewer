import type { ComponentChildren } from 'preact';
import {
  useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import type { AppState, SettingsChange } from '@typings/app';
import dialogStack from '@hooks/dialog-stack';
import translatorFor from '@i18n/translator-for';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import { Page, pageOf } from './page';
import withSettings from './settings';
import AppContext, { type AppValue, type LeaveCheck } from './app-context';
import useAppActions from './use-app-actions';
import useOpenFolder from './use-open-folder';

export { Page } from './page';
export { default as useDesktop } from './use-desktop';

export type { LeaveCheck, AppValue } from './app-context';

const mayLeave = (check: LeaveCheck | null) => check?.() ?? Promise.resolve(true);

interface Props {
  state?: AppState | undefined;
  children: ComponentChildren;
}

export const AppProvider = ({ state: given, children }: Props) => {
  const { app, desktop } = useServices();
  const [state, setState] = useState<AppState | null>(given ?? null);
  const leaveCheckRef = useRef<LeaveCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // WHY: a count, not a flag, so every drop is seen even two in a row.
  const [drops, setDrops] = useState(0);
  const language = state?.language ?? '';
  const i18n = useMemo(() => translatorFor(language), [language]);
  const { run: load } = useRequest(() => app.get());

  const { openFolder, openDownloaded } = useOpenFolder({
    i18n, load, setState, setBusy, setError,
  });

  const { run: close } = useRequest(() => app.closeFolder());
  const { run: forget } = useRequest((path: string) => app.forgetRecent(path));
  const { run: save } = useRequest((change: SettingsChange) => app.saveSettings(change));

  const backToFolders = useCallback(async () => {
    if (!await mayLeave(leaveCheckRef.current)) {
      return;
    }

    const answer = await close();

    if (!answer?.ok) {
      return;
    }

    setError('');
    setState(answer.data);
  }, [close, setError]);

  const saveSettings = useCallback(async (change: SettingsChange) => {
    setState((current) => current && withSettings(current, change));

    if (change.language !== undefined) {
      setError('');
    }

    await save(change);
  }, [save, setError]);

  const forgetRecent = useCallback(async (path: string) => {
    const answer = await forget(path);

    if (answer?.ok) {
      setState(answer.data);
    }
  }, [forget]);

  const setLeaveCheck = useCallback((check: LeaveCheck | null) => {
    leaveCheckRef.current = check;
  }, []);

  const sayNotResponding = useCallback(() => {
    setError(i18n.t('notResponding'));
  }, [i18n]);

  const actions = useAppActions({
    openFolder, openDownloaded, backToFolders, saveSettings, forgetRecent,
  });

  const page = state && pageOf(state);

  useEffect(() => {
    if (given) {
      return;
    }

    load().then((answer) => {
      if (answer?.ok) {
        setState(answer.data);
      }
    }).catch(reportBug);
  }, [given, load]);

  // WHY: registered before the page shows, so a drop never meets the page it replaced.
  useLayoutEffect(() => {
    desktop.onFolderDropped((path) => {
      setDrops((count) => count + 1);

      // WHY: a dialog holds the page: what is dropped while one is shown opens nothing under it.
      if (page === Page.Home && path && !dialogStack.anyShown) {
        openFolder(path).catch(reportBug);
      }
    });
  }, [desktop, page, openFolder]);

  useEffect(() => {
    desktop.onCloseRequest(() => mayLeave(leaveCheckRef.current));
  }, [desktop]);

  const confirmLeave = useCallback(() => mayLeave(leaveCheckRef.current), []);

  const value = useMemo(() => state && page && {
    state,
    page,
    busy,
    error,
    drops,
    setLeaveCheck,
    confirmLeave,
    sayNotResponding,
    ...actions,
  }, [state, page, busy, error, drops, setLeaveCheck, confirmLeave, sayNotResponding, actions]);

  if (!value) {
    return null;
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = (): AppValue => {
  const value = useContext(AppContext);

  if (!value) {
    throw new Error('useApp needs an AppProvider above it');
  }

  return value;
};
