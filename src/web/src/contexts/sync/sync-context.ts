import { createContext } from 'preact';
import type { SyncView } from '@typings/sync';
import type { Sync } from '@typings/sync-context';

export enum SyncAction {
  Pull = 'pull',
  Push = 'push',
  Publish = 'publish',
  Change = 'change',
  Details = 'details',
  KeepLocal = 'keep-local',
}

const SyncContext = createContext<Sync | null>(null);

// WHY: the view alone, so what draws the transcript is not drawn again as an action starts.
export const SyncViewContext = createContext<SyncView | null>(null);

export default SyncContext;
