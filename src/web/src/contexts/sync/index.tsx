import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { SyncView } from '@typings/sync';
import type { Sync } from '@typings/sync-context';
import SyncContext, { SyncViewContext } from './sync-context';
import useSyncValue from './use-sync-value';

export { SyncAction } from './sync-context';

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
