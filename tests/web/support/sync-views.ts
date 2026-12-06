import type { SyncView } from '@typings/sync';

export const LOCAL: SyncView = {
  repository: null,
  revision: null,
  incoming: null,
  changes: [],
  conflicts: [],
  canPush: false,
  signedIn: false,
  problems: [],
  throttled: null,
  shadowed: null,
  needsPull: false,
  pullCutShort: false,
  unreadableLink: false,
  progress: null,
  account: null,
  review: { records: {}, parts: {}, description: null },
  last: { records: {}, parts: {}, description: null },
  written: { records: {}, parts: {}, description: null },
  changedHere: { records: [], parts: [], description: false },
  rejected: [],
  bookRemoved: null,
  rebasing: false,
  rebaseNeedsSignIn: false,
};

export const linked = (more: Partial<SyncView> = {}): SyncView => ({
  ...LOCAL,
  repository: { address: 'https://ged.example.org', name: 'Example Repository' },
  revision: 7,
  signedIn: true,
  account: { id: 'a1', name: 'Olena' },
  progress: { records: 10, accepted: 10 },
  ...more,
});
