import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { SyncView } from '@domain/sync';
import SyncContext, { type Sync, SyncViewContext } from './sync-context';
import useSyncValue from './use-sync-value';

export {
  type Publisher, type Sync, SyncAction, type SyncPause,
} from './sync-context';

export const SyncProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useSyncValue();

  return (
    <SyncContext.Provider value={value}>
      <SyncViewContext.Provider value={value.view}>{children}</SyncViewContext.Provider>
    </SyncContext.Provider>
  );
};

export const useSync = (): Sync => {
  const value = useContext(SyncContext);

  if (!value) {
    throw new Error('useSync needs a SyncProvider above it');
  }

  return value;
};

export const useSyncView = (): SyncView | null => useContext(SyncViewContext);
