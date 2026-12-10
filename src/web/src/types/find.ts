import type { TextRange, ValuePlace } from './issue-slots';

export interface FindMatch extends ValuePlace, TextRange {
  readonly value: number;
  readonly nth: number;
}

export interface FindAnchor {
  readonly record: number;
  readonly value: number;
  readonly start: number;
}
