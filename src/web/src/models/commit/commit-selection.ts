import { ChangeKind, ChangeState } from '@domain/sync';
import type { Change } from '@typings/sync';
import Enums from '@domain/enums';

export enum PartTick {
  All = 'all',
  Some = 'some',
  None = 'none',
}

class CommitSelection {
  private static readonly SENDABLE: readonly ChangeState[] = [
    ChangeState.Local, ChangeState.Rejected, ChangeState.Outdated,
  ];

  private readonly order: readonly string[];

  private readonly sendable: ReadonlySet<string>;

  private readonly records = new Map<string, string[]>();

  private readonly statuses = new Map<string, string>();

  private readonly statusParts = new Map<string, string>();

  constructor(changes: readonly Change[], private readonly unticked = new Set<string>()) {
    const order: string[] = [];
    const sendable = new Set<string>();

    changes.forEach((change) => {
      const { key } = change;

      if (!order.includes(key)) {
        order.push(key);
      }

      if (!CommitSelection.sends(change)) {
        return;
      }

      sendable.add(key);
      const kind = Enums.parse(ChangeKind, change.kind);
      const part = change.part ?? '';

      if (kind === ChangeKind.Status) {
        this.statuses.set(part, key);
        this.statusParts.set(key, part);
      } else if (kind !== ChangeKind.Description) {
        const keys = this.records.get(part) ?? [];

        if (!keys.includes(key)) {
          keys.push(key);
        }

        this.records.set(part, keys);
      }
    });

    this.order = order;
    this.sendable = sendable;
  }

  next(changes: readonly Change[]): CommitSelection {
    const keys = new Set(changes.map((change) => change.key));

    return new CommitSelection(changes, new Set([...this.unticked].filter((key) => keys.has(key))));
  }

  isTicked(key: string): boolean {
    return this.canTick(key) && !this.unticked.has(key);
  }

  canTick(key: string): boolean {
    if (!this.sendable.has(key)) {
      return false;
    }

    const part = this.statusParts.get(key);

    if (part === undefined) {
      return true;
    }

    return (this.records.get(part) ?? []).every((record) => !this.unticked.has(record));
  }

  waitsForRecords(key: string): boolean {
    return this.sendable.has(key) && this.statusParts.has(key) && !this.canTick(key);
  }

  toggle(key: string): void {
    if (!this.canTick(key)) {
      return;
    }

    if (this.unticked.has(key)) {
      this.unticked.delete(key);

      return;
    }

    this.unticked.add(key);

    this.records.forEach((keys, part) => {
      const status = this.statuses.get(part);

      if (keys.includes(key) && status !== undefined) {
        this.unticked.add(status);
      }
    });
  }

  togglePart(part: string): void {
    const keys = this.partKeys(part);

    if (this.partState(part) === PartTick.All) {
      keys.forEach((key) => this.unticked.add(key));
    } else {
      keys.forEach((key) => this.unticked.delete(key));
    }
  }

  canTickPart(part: string): boolean {
    return this.partKeys(part).length > 0;
  }

  partState(part: string): PartTick {
    const ticked = this.partKeys(part).filter((key) => this.isTicked(key)).length;

    if (ticked === 0) {
      return PartTick.None;
    }

    return ticked === this.partKeys(part).length ? PartTick.All : PartTick.Some;
  }

  get keys(): readonly string[] {
    return this.order.filter((key) => this.isTicked(key));
  }

  get count(): number {
    return this.keys.length;
  }

  private partKeys(part: string): string[] {
    const status = this.statuses.get(part);

    return [...this.records.get(part) ?? [], ...status === undefined ? [] : [status]];
  }

  private static sends(change: Change): boolean {
    const state = Enums.parse(ChangeState, change.state);
    const held = change.heldCode !== undefined || change.held !== undefined;

    return state !== undefined && CommitSelection.SENDABLE.includes(state) && !held;
  }
}

export default CommitSelection;
