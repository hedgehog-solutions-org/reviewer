import { type Dispatch, type StateUpdater, useCallback } from 'preact/hooks';
import type { Answer } from '@api/answer';
import type { AppState } from '@typings/app';
import type { Translator } from '@i18n/translator';
import { useServices } from '../services';
import useRequest from '../services/use-request';
import openRefusal from './open-refusal';

export interface OpenFolderNeeds {
  readonly i18n: Translator;
  load(): Promise<Answer<AppState> | null>;
  setState: Dispatch<StateUpdater<AppState | null>>;
  setBusy(busy: boolean): void;
  setError(error: string): void;
}

export interface OpenFolder {
  openFolder(path: string): Promise<void>;
  openDownloaded(state: AppState): void;
}

const useOpenFolder = ({
  i18n, load, setState, setBusy, setError,
}: OpenFolderNeeds): OpenFolder => {
  const { app } = useServices();
  const { run: open } = useRequest((path: string) => app.openFolder(path));

  const openFolder = useCallback(async (path: string) => {
    setError('');
    setBusy(true);

    try {
      const answer = await open(path);

      if (answer?.ok) {
        setState(answer.data);

        return;
      }

      if (answer) {
        setError(openRefusal(i18n, answer.refusal, answer.status));
      }

      const fresh = answer && await load();

      if (!fresh) {
        setError(i18n.t('notResponding'));
      } else if (fresh.ok) {
        setState(fresh.data);
      }
    } finally {
      setBusy(false);
    }
  }, [i18n, open, load, setState, setBusy, setError]);

  const openDownloaded = useCallback((opened: AppState) => {
    setError('');
    setState(opened);
  }, [setState, setError]);

  return { openFolder, openDownloaded };
};

export default useOpenFolder;
