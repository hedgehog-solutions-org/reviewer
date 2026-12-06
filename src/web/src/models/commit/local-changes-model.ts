import {
  type Change, ChangeKind, type ChangeRefusal, ChangeState, HeldCode,
  type RecordContent, type SyncView, type UndoTarget,
} from '@domain/sync';
import Enums from '@domain/enums';
import type { BookRecord, Field, Part } from '@domain/book';
import RecordNumber from '../record-number';
import ChangeTones, { ChangeMark, type ChangeTone } from './change-tones';
import HeldReasons from './held-reasons';

export enum ChangeBadge {
  Rejected = 'rejected',
  Outdated = 'outdated',
}

export interface Phrase {
  readonly key: string;
  readonly values: Readonly<Record<string, string>>;
}

export interface ChangeItem {
  readonly key: string;
  readonly change: Change;
  readonly title: string;
  readonly kindLabel: string | null;
  readonly badge: ChangeBadge | null;
  readonly badgeLabel: string | null;
  readonly badgeTitle: string | null;
  readonly tone: ChangeTone | null;
  readonly note: string | null;
  readonly hint: string | null;
  readonly held: string | null;
  readonly refusal: ChangeRefusal | null;
  readonly moved: Phrase | null;
  readonly sendAgain: UndoTarget | null;
  readonly replacesElsewhere: boolean;
  readonly undo: UndoTarget;
  readonly undoable: boolean;
  readonly undoTitle: string;
  readonly selectable: boolean;
  readonly fields: readonly Field[];
}

export interface ChangeGroup {
  readonly part: string;
  readonly title: string;
  readonly items: readonly ChangeItem[];
}

export interface ConflictItem {
  readonly key: string;
  readonly record: string;
  readonly title: string;
  readonly part: string | null;
  readonly fields: readonly Field[];
  readonly mine: RecordContent | null;
  readonly theirs: RecordContent | null;
  readonly selectable: boolean;
  readonly keepMineNote: string | null;
  readonly rejectedAuthor: string | null;
}

export interface RejectedItem {
  readonly key: string;
  readonly record: string;
  readonly title: string;
  readonly note: string | null;
  readonly sendAgain: UndoTarget | null;
  readonly removable: boolean;
  readonly content: BookRecord | null;
  readonly fields: readonly Field[];
  readonly selectable: boolean;
  readonly change: ChangeItem | null;
}

export interface ChangeTarget {
  readonly record?: string;
  readonly part?: string;
}

class LocalChangesModel {
  private static readonly KIND_LABELS: Readonly<Record<ChangeKind, string>> = {
    [ChangeKind.Edit]: 'changeEdit',
    [ChangeKind.Add]: 'changeAdd',
    [ChangeKind.Remove]: 'changeRemove',
    [ChangeKind.Status]: 'changeStatus',
    [ChangeKind.Moved]: 'changeMoved',
    [ChangeKind.Description]: 'changeDescription',
  };

  private static readonly BADGES: Readonly<Record<ChangeState, ChangeBadge | null>> = {
    [ChangeState.Local]: null,
    [ChangeState.Waiting]: null,
    [ChangeState.Rejected]: ChangeBadge.Rejected,
    [ChangeState.Outdated]: ChangeBadge.Outdated,
  };

  private static readonly BADGE_LABELS: Readonly<Record<ChangeBadge, readonly [string, string]>> = {
    [ChangeBadge.Rejected]: ['markSuggestionRejected', 'stateRejectedTitle'],
    [ChangeBadge.Outdated]: ['stateOutdated', 'stateOutdatedTitle'],
  };

  private static readonly BADGE_MARKS: Readonly<Record<ChangeBadge, ChangeMark>> = {
    [ChangeBadge.Rejected]: ChangeMark.Rejected,
    [ChangeBadge.Outdated]: ChangeMark.Outdated,
  };

  private readonly records: ReadonlySet<string>;

  private readonly rejectedIds: ReadonlySet<string>;

  constructor(
    private readonly view: SyncView,
    private readonly parts: readonly Part[],
  ) {
    this.records = new Set(parts.flatMap((part) => part.records.map((record) => record.id)));
    this.rejectedIds = new Set(view.rejected.map((item) => item.record));
  }

  get items(): ChangeItem[] {
    return this.view.changes.map((change) => this.item(change));
  }

  get rejected(): RejectedItem[] {
    return this.view.rejected.map((rejected) => {
      const found = this.entry(rejected.record);

      const change = this.view.changes.find((item) => (
        item.record === rejected.record && LocalChangesModel.isRecordChange(item)));

      return {
        key: `rejected:${rejected.record}`,
        record: rejected.record,
        title: rejected.title,
        note: rejected.note,
        sendAgain: change ? null : { record: rejected.record },
        removable: !change && found !== null,
        content: found?.record ?? null,
        fields: found?.part.fields ?? [],
        selectable: found !== null,
        change: change ? this.item(change) : null,
      };
    });
  }

  get rejectedSuggestions(): ChangeItem[] {
    return this.view.changes
      .filter((change) => LocalChangesModel.inRejected(change)
        && !LocalChangesModel.isDescription(change))
      .map((change) => this.item(change));
  }

  get description(): ChangeItem[] {
    const changes = this.view.changes.filter(LocalChangesModel.isDescription);

    return changes.map((change) => this.item(change));
  }

  get elsewhere(): number {
    const { elsewhere } = this.view;

    return typeof elsewhere === 'number' && elsewhere > 0 ? elsewhere : 0;
  }

  get problems(): readonly string[] {
    return this.view.problems;
  }

  get empty(): boolean {
    const { view } = this;

    return view.changes.length === 0 && view.conflicts.length === 0 && view.rejected.length === 0;
  }

  get conflicts(): ConflictItem[] {
    return this.view.conflicts.map((conflict) => {
      const rejectedAuthor = conflict.rejectedAuthor ?? null;

      return {
        key: `conflict:${conflict.record}`,
        record: conflict.record,
        title: conflict.title,
        part: conflict.part,
        fields: this.fieldsOf(conflict.part),
        mine: conflict.mine,
        theirs: conflict.theirs,
        selectable: this.records.has(conflict.record),
        keepMineNote: conflict.theirs === null && rejectedAuthor === null ? 'conflictKeepMineReadd' : null,
        rejectedAuthor,
      };
    });
  }

  get groups(): ChangeGroup[] {
    const changes = this.view.changes.filter((change) => !LocalChangesModel.isDescription(change)
      && !LocalChangesModel.inRejected(change) && !this.ofRejectedRecord(change));

    const order = this.parts.map((part) => part.id);

    changes.forEach((change) => {
      const part = change.part ?? '';

      if (!order.includes(part)) {
        order.push(part);
      }
    });

    return order
      .map((partId) => ({
        part: partId,
        title: this.titleOf(partId),
        items: changes
          .filter((change) => (change.part ?? '') === partId)
          .map((change) => this.item(change)),
      }))
      .filter((group) => group.items.length > 0);
  }

  static keyFor(
    items: Iterable<ChangeItem | ConflictItem | RejectedItem>,
    target: ChangeTarget,
  ): string | null {
    const found = Array.from(items).find((item) => {
      if (!('change' in item) || 'record' in item) {
        return target.record !== undefined && 'record' in item && item.record === target.record;
      }

      const { change } = item;

      if (target.record !== undefined) {
        return change.record === target.record;
      }

      const status = Enums.parse(ChangeKind, change.kind) === ChangeKind.Status;

      return status && change.part === target.part;
    });

    return found?.key ?? null;
  }

  private item(change: Change): ChangeItem {
    const kind = Enums.parse(ChangeKind, change.kind);
    const state = Enums.parse(ChangeState, change.state);
    const badge = state === undefined ? null : LocalChangesModel.BADGES[state];
    const held = change.heldCode ?? (change.held !== undefined ? '' : null);
    const status = kind === ChangeKind.Status;
    const description = kind === ChangeKind.Description;
    const part = change.part ?? '';
    let undo: UndoTarget = { part };

    if (description) {
      undo = { description: true };
    } else if (!status && change.record !== undefined) {
      undo = { record: change.record };
    }

    const [badgeLabel, badgeTitle] = badge ? LocalChangesModel.BADGE_LABELS[badge] : [null, null];
    const undoTitle = kind === ChangeKind.Moved ? 'undoMovedTitle' : 'undoTitle';
    const rejectedHold = Enums.parse(HeldCode, change.heldCode) === HeldCode.RejectedSuggestion;

    return {
      key: `${String(change.kind)}:${status ? part : change.record ?? ''}`,
      change,
      title: change.title ?? '',
      kindLabel: kind === undefined ? null : LocalChangesModel.KIND_LABELS[kind],
      badge,
      badgeLabel,
      badgeTitle,
      tone: badge ? ChangeTones.of(LocalChangesModel.BADGE_MARKS[badge]) : null,
      note: change.note !== undefined && !HeldReasons.notes(change.heldCode) ? change.note : null,
      hint: badge === ChangeBadge.Outdated && held === null ? 'stateOutdatedHint' : null,
      held,
      refusal: change.refusal ?? null,
      moved: kind === ChangeKind.Moved ? this.placeOf(change) : null,
      sendAgain: rejectedHold ? undo : null,
      replacesElsewhere: change.replacesElsewhere === true,
      undo,
      undoable: kind !== undefined && state !== undefined,
      undoTitle,
      selectable: status
        ? this.parts.some((found) => found.id === part)
        : !description && change.record !== undefined && this.records.has(change.record),
      fields: this.fieldsOf(part),
    };
  }

  private placeOf(change: Change): Phrase | null {
    const id = change.record;
    const found = id === undefined ? null : this.entry(id);

    if (!found) {
      return null;
    }

    const { part } = found;
    const index = part.records.findIndex((record) => record.id === id);
    const before = part.records[index - 1];
    const title = part.title || part.id;
    const record = before ? this.numberOf(before.id) : null;
    const { from } = change;

    if (!from || from.part === null) {
      if (record === null) {
        return { key: 'changeMovedFirst', values: { part: title } };
      }

      return { key: 'changeMovedAfter', values: { record, part: title } };
    }

    if (from.part !== part.id) {
      const was = this.titleOf(from.part);

      if (record === null) {
        return { key: 'changeMovedFromPartFirst', values: { from: was, part: title } };
      }

      return { key: 'changeMovedFromPart', values: { from: was, record, part: title } };
    }

    if (from.after === null) {
      return record === null ? null : { key: 'changeMovedFromFirst', values: { record } };
    }

    const was = this.numberOf(from.after);

    if (record === null) {
      return { key: 'changeMovedWithinFirst', values: { from: was } };
    }

    return { key: 'changeMovedWithin', values: { from: was, record } };
  }

  private numberOf(id: string): string {
    const no = RecordNumber.of(this.parts, id);

    return no ? `№ ${no}` : id;
  }

  private entry(id: string): { readonly part: Part; readonly record: BookRecord } | null {
    const part = this.parts.find((found) => found.records.some((record) => record.id === id));
    const record = part?.records.find((found) => found.id === id);

    return part && record ? { part, record } : null;
  }

  private static inRejected(change: Change): boolean {
    return Enums.parse(ChangeState, change.state) === ChangeState.Rejected
      && Enums.parse(ChangeKind, change.kind) !== undefined;
  }

  private ofRejectedRecord(change: Change): boolean {
    return change.record !== undefined && this.rejectedIds.has(change.record)
      && LocalChangesModel.isRecordChange(change);
  }

  private static isRecordChange(change: Change): boolean {
    const kind = Enums.parse(ChangeKind, change.kind);

    return kind === ChangeKind.Edit || kind === ChangeKind.Moved || kind === ChangeKind.Remove;
  }

  private static isDescription(change: Change): boolean {
    return Enums.parse(ChangeKind, change.kind) === ChangeKind.Description;
  }

  private titleOf(partId: string): string {
    const part = this.parts.find((found) => found.id === partId);

    return part?.title || partId;
  }

  private fieldsOf(partId: string | null): readonly Field[] {
    return this.parts.find((part) => part.id === partId)?.fields ?? [];
  }
}

export default LocalChangesModel;
