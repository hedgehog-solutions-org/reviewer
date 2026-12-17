import { useMemo } from 'preact/hooks';
import type { AppState, SettingsChange } from '@typings/app';
import { useServices } from '../services';
import reportBug from '../services/report-bug';

export interface AppActions {
  openFolder(path: string): void;
  chooseFolder(): void;
  openDownloaded(state: AppState): void;
  backToFolders(): void;
  saveSettings(change: SettingsChange): void;
  forgetRecent(path: string): void;
  openExternal(url: string): void;
}

interface Needs {
  openFolder(path: string): Promise<void>;
  openDownloaded(state: AppState): void;
  backToFolders(): Promise<void>;
  saveSettings(change: SettingsChange): Promise<void>;
  forgetRecent(path: string): Promise<void>;
}

const useAppActions = (needs: Needs): AppActions => {
  const { desktop } = useServices();

  const {
    openFolder, openDownloaded, backToFolders, saveSettings, forgetRecent,
  } = needs;

  return useMemo(() => ({
    openFolder: (path) => openFolder(path).catch(reportBug),
    chooseFolder: () => desktop.pickFolder().then((path) => {
      if (path) {
        return openFolder(path);
      }

      return undefined;
    }).catch(reportBug),
    openDownloaded,
    backToFolders: () => backToFolders().catch(reportBug),
    saveSettings: (change) => saveSettings(change).catch(reportBug),
    forgetRecent: (path) => forgetRecent(path).catch(reportBug),
    openExternal: (url) => desktop.openExternal(url),
  }), [desktop, openFolder, openDownloaded, backToFolders, saveSettings, forgetRecent]);
};

export default useAppActions;
