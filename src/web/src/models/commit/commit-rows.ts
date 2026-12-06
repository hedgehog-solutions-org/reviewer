import { ChangeKind, ChangeState } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import Enums from '@domain/enums';
import type { Part } from '@typings/book';
import type { ChangeItem, ChangeTarget } from '@typings/local-changes-model';
import RecordNumber from '../record-number';
import LocalChangesModel from './local-changes-model';

export interface ChangeRow {
  readonly id: string;
  readonly key: string;
  readonly items: readonly ChangeItem[];
  readonly no: string | null;
}

export interface PartRows {
  readonly part: string;
  readonly id: string;
  readonly title: string;
  readonly records: readonly ChangeRow[];
  readonly status: ChangeRow | null;
}

export enum CommitArea {
  Conflict = 'conflict',
  Rejected = 'rejected',
  List = 'list',
}

export interface CommitPlace {
  readonly area: CommitArea;
  readonly id: string;
}

class CommitRows {
  private static readonly HEAD_PREFIX = 'head:';

  readonly description: ChangeRow | null;

  readonly parts: readonly PartRows[];

  readonly model: LocalChangesModel;

  private readonly items: readonly ChangeItem[];

  constructor(view: SyncView, private readonly documentParts: readonly Part[]) {
    this.model = new LocalChangesModel(view, documentParts);

    this.items = this.model.items.filter((item) => (
      Enums.parse(ChangeState, item.change.state) !== ChangeState.Waiting));

    const description = this.items
      .filter((item) => CommitRows.kindOf(item) === ChangeKind.Description);

    this.description = this.rows(description)[0] ?? null;

    const records = this.items
      .filter((item) => CommitRows.kindOf(item) !== ChangeKind.Description);

    const order = documentParts.map((part) => part.id);

    records.forEach((item) => {
      const part = item.change.part ?? '';

      if (!order.includes(part)) {
        order.push(part);
      }
    });

    this.parts = order
      .map((id) => {
        const own = records.filter((item) => (item.change.part ?? '') === id);
        const status = own.filter((item) => CommitRows.kindOf(item) === ChangeKind.Status);

        return {
          part: id,
          id: `${CommitRows.HEAD_PREFIX}${id}`,
          title: documentParts.find((found) => found.id === id)?.title || id,
          records: this.rows(own.filter((item) => !status.includes(item))),
          status: this.rows(status)[0] ?? null,
        };
      })
      .filter((group) => group.records.length > 0 || group.status !== null);
  }

  get empty(): boolean {
    return this.description === null && this.parts.length === 0;
  }

  order(): string[] {
    const ids: string[] = [];

    if (this.description) {
      ids.push(this.description.id);
    }

    this.parts.forEach((group) => {
      ids.push(group.id, ...group.records.map((row) => row.id));

      if (group.status) {
        ids.push(group.status.id);
      }
    });

    return ids;
  }

  static keep(
    before: readonly string[],
    selected: string | null,
    order: readonly string[],
  ): string | null {
    if (selected !== null && order.includes(selected)) {
      return selected;
    }

    const at = selected === null ? -1 : before.indexOf(selected);

    if (at !== -1) {
      const next = before.slice(at + 1).find((id) => order.includes(id));

      if (next !== undefined) {
        return next;
      }

      const earlier = before.slice(0, at).reverse().find((id) => order.includes(id));

      if (earlier !== undefined) {
        return earlier;
      }
    }

    return order[0] ?? null;
  }

  place(target: ChangeTarget): CommitPlace | null {
    const { conflicts, rejected } = this.model;
    const key = LocalChangesModel.keyFor([...conflicts, ...rejected, ...this.items], target);

    if (key === null) {
      return null;
    }

    if (conflicts.some((item) => item.key === key)) {
      return { area: CommitArea.Conflict, id: key };
    }

    if (rejected.some((item) => item.key === key)) {
      return { area: CommitArea.Rejected, id: key };
    }

    const item = this.items.find((found) => found.key === key);

    return item ? { area: CommitArea.List, id: item.change.key } : null;
  }

  private rows(items: readonly ChangeItem[]): ChangeRow[] {
    const keys: string[] = [];

    items.forEach((item) => {
      if (!keys.includes(item.change.key)) {
        keys.push(item.change.key);
      }
    });

    return keys.map((key) => {
      const own = items.filter((item) => item.change.key === key);
      const record = own[0]?.change.record;

      const no = record === undefined
        ? null : RecordNumber.of(this.documentParts, record);

      return {
        id: key, key, items: own, no,
      };
    });
  }

  private static kindOf(item: ChangeItem): ChangeKind | undefined {
    return Enums.parse(ChangeKind, item.change.kind);
  }
}

export default CommitRows;
