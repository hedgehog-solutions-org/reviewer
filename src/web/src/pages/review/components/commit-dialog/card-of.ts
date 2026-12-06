import type { CommitSheet } from '@contexts/commit';
import type { CardState } from '@models/commit/commit-dialog-state';

const cardOf = (sheet: CommitSheet, key: string): CardState => sheet.cards[key] ?? {
  busy: sheet.busy, error: null, expanded: false, confirming: false, removing: false,
};

export default cardOf;
