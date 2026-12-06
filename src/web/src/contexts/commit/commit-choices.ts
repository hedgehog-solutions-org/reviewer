import type { Part } from '@typings/book';
import type { SyncView } from '@typings/sync';
import CommitDialogState from '@models/commit/commit-dialog-state';
import CommitRows, { CommitArea } from '@models/commit/commit-rows';
import CommitSelection from '@models/commit/commit-selection';
import type {
  ChangeItem, ChangeTarget, ConflictItem, RejectedItem,
} from '@typings/local-changes-model';
import type { CommitFocusRequest } from '@typings/commit-context';
import { type CardAction, CommitFocus } from './commit-context';

export type CommitItem = ChangeItem | ConflictItem | RejectedItem;

class CommitChoices {
  view: SyncView | null = null;

  parts: readonly Part[] = [];

  rows: CommitRows | null = null;

  selection: CommitSelection | null = null;

  selected: string | null = null;

  rejectedOpen = false;

  repository = '';

  loaded = false;

  readonly cards = new CommitDialogState();

  focus: CommitFocusRequest = {
    target: CommitFocus.None, key: '', action: null, tick: 0,
  };

  private order: readonly string[] = [];

  private items = new Map<string, CommitItem>();

  constructor(readonly bookId: string) {}

  see(view: SyncView | null, parts: readonly Part[]): void {
    this.view = view;
    this.parts = parts;

    if (view?.repository) {
      this.repository = view.repository.name;
    }

    const rows = view ? new CommitRows(view, parts) : null;
    this.rows = rows;

    if (view) {
      const { changes } = view;
      this.selection = this.selection ? this.selection.next(changes) : new CommitSelection(changes);
    }

    const { model } = rows ?? {};

    this.items = new Map([
      ...model?.conflicts ?? [], ...model?.rejected ?? [], ...model?.items ?? [],
    ].map((item) => [item.key, item]));

    const order = rows ? rows.order() : [];
    this.selected = CommitRows.keep(this.order, this.selected, order);
    this.order = order;
  }

  get keys(): readonly string[] {
    return Array.from(this.items.keys());
  }

  item(key: string): CommitItem | undefined {
    return this.items.get(key);
  }

  reveal(target: ChangeTarget): void {
    const place = this.rows?.place(target) ?? null;

    if (!place) {
      return;
    }

    if (place.area === CommitArea.Rejected) {
      this.rejectedOpen = true;
    }

    if (place.area !== CommitArea.List) {
      this.focusOn(CommitFocus.Card, place.id);

      return;
    }

    this.selected = place.id;
    this.focusOn(CommitFocus.Home);
  }

  select(id: string): void {
    this.selected = id;
    this.focusOn(CommitFocus.Home);
  }

  tick(id: string): void {
    const { selection, rows } = this;

    if (!selection || !rows) {
      return;
    }

    const group = rows.parts.find((found) => found.id === id);

    if (group) {
      selection.togglePart(group.part);
    } else {
      selection.toggle(id);
    }
  }

  foldRejected(): void {
    this.rejectedOpen = !this.rejectedOpen;
  }

  focusOn(target: CommitFocus, key = '', action: CardAction | null = null): void {
    this.focus = {
      target, key, action, tick: this.focus.tick + 1,
    };
  }
}

export default CommitChoices;

export const isConflict = (item: CommitItem): item is ConflictItem => !('change' in item);

export const isRejected = (item: CommitItem): item is RejectedItem => (
  'change' in item && 'record' in item
);

export const changeOf = (item: CommitItem): ChangeItem | null => {
  if (isConflict(item)) {
    return null;
  }

  return isRejected(item) ? item.change : item;
};
