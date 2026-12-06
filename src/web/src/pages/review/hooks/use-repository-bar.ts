import { useMemo } from 'preact/hooks';
import { type SyncAction, useSync } from '@contexts/sync';
import { useTranslator } from '@i18n/provider';
import RepositoryBarModel from '../models/repository-bar-model';

export interface RepositoryBarState {
  readonly model: RepositoryBarModel | null;
  readonly acting: SyncAction | null;
  pull(): void;
  push(): void;
  signIn(): void;
  publish(): void;
  keepLocal(): void;
}

const useRepositoryBar = (): RepositoryBarState => {
  const i18n = useTranslator();

  const {
    view, repositories, unsaved, pause, offline, acting, pull, askPush, publish, keepLocal,
  } = useSync();

  const model = useMemo(() => {
    if (!view) {
      return null;
    }

    const { closed, minutes } = pause;

    return new RepositoryBarModel(view, repositories, i18n, unsaved, closed, minutes, offline);
  }, [view, repositories, i18n, unsaved, pause, offline]);

  return useMemo(() => {
    const idle = acting === null && model !== null && model.visible;

    return {
      model,
      acting,
      // WHY: a key does what its button does, and nothing while that button cannot act.
      pull: () => {
        if (idle && model.showPull && model.pullEnabled) {
          pull();
        }
      },
      push: () => {
        if (idle && model.showPush && model.pushEnabled) {
          askPush();
        }
      },
      // WHY: a link that only a signed-in pull brings up to date signs in by pulling.
      signIn: pull,
      publish,
      keepLocal,
    };
  }, [model, acting, pull, askPush, publish, keepLocal]);
};

export default useRepositoryBar;
