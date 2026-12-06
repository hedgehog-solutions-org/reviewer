import { ChangeKind, ChangeState } from '@domain/sync';
import type { Change, SyncView } from '@typings/sync';
import Enums from '@domain/enums';
import type { Translator } from '@i18n/translator';

export enum LocalEdgeKind {
  Changed = 'changed',
  New = 'new',
  Suggested = 'suggested',
}

export interface LocalEdge {
  readonly kind: LocalEdgeKind;
  readonly title: string;
}

class LocalEdges {
  private static readonly TITLES: Readonly<Record<LocalEdgeKind, string>> = {
    [LocalEdgeKind.Changed]: 'markChangedTitle',
    [LocalEdgeKind.New]: 'markNewTitle',
    [LocalEdgeKind.Suggested]: 'markSuggestedTitle',
  };

  private readonly records = new Set<string>();

  private readonly added = new Set<string>();

  private readonly parts = new Set<string>();

  private readonly description: boolean = false;

  private readonly suggestedRecords = new Set<string>();

  private readonly suggestedParts = new Set<string>();

  private suggestedDescription = false;

  constructor(view: SyncView | null, private readonly i18n: Translator) {
    if (!view || view.repository === null) {
      return;
    }

    const { changedHere } = view;
    changedHere.records.forEach((id) => this.records.add(id));
    changedHere.parts.forEach((id) => this.parts.add(id));
    this.description = changedHere.description;

    view.changes.forEach((change) => {
      const kind = Enums.parse(ChangeKind, change.kind);

      if (kind === ChangeKind.Add && change.record !== undefined) {
        this.added.add(change.record);
      }

      if (Enums.parse(ChangeState, change.state) === ChangeState.Waiting) {
        this.suggested(change, kind);
      }
    });
  }

  forRecord(id: string): LocalEdge | null {
    if (this.records.has(id)) {
      return this.edge(this.added.has(id) ? LocalEdgeKind.New : LocalEdgeKind.Changed);
    }

    return this.suggestedRecords.has(id) ? this.edge(LocalEdgeKind.Suggested) : null;
  }

  forPart(id: string): LocalEdge | null {
    if (this.parts.has(id)) {
      return this.edge(LocalEdgeKind.Changed);
    }

    return this.suggestedParts.has(id) ? this.edge(LocalEdgeKind.Suggested) : null;
  }

  forDescription(): LocalEdge | null {
    if (this.description) {
      return this.edge(LocalEdgeKind.Changed);
    }

    return this.suggestedDescription ? this.edge(LocalEdgeKind.Suggested) : null;
  }

  private suggested(change: Change, kind: ChangeKind | undefined): void {
    if (kind === ChangeKind.Description) {
      this.suggestedDescription = true;
    } else if (kind === ChangeKind.Status && change.part !== undefined) {
      this.suggestedParts.add(change.part);
    } else if (change.record !== undefined && kind !== ChangeKind.Remove) {
      this.suggestedRecords.add(change.record);
    }
  }

  private edge(kind: LocalEdgeKind): LocalEdge {
    return { kind, title: this.i18n.t(LocalEdges.TITLES[kind]) };
  }
}

export default LocalEdges;
