import type Direction from '@domain/direction';
import type { MarkKind } from '@domain/marked-text';
import type {
  Slot, IssueMark, Selected, ValuePlace,
} from './issue-slots';

export interface FocusRequest {
  readonly slot: Slot;
  readonly tick: number;
  readonly caret: boolean;
}

export interface Issues {
  readonly position: number;
  readonly total: number;
  readonly current: Slot | null;
  readonly currentMark: IssueMark | null;
  readonly canMark: boolean;
  readonly canWrap: boolean;
  readonly request: FocusRequest | null;
  goto(direction: Direction): void;
  dismiss(): void;
  mark(kind: MarkKind): void;
  follow(slot: Slot | null, selected: Selected | null): void;
  recount(): void;
  recountValue(place: ValuePlace, text: string): void;
}
