import type { MarkKind, Segment } from '@domain/marked-text';

export interface ValuePlace {
  readonly record: number;
  readonly key: string;
}

export interface Slot extends ValuePlace {
  readonly idx: number;
  readonly vacant: boolean;
}

export interface ValueText extends ValuePlace {
  readonly text: string;
}

export interface IssueMark extends ValuePlace {
  readonly idx: number;
  readonly kind: MarkKind;
  readonly value: number;
}

export interface Slots {
  readonly values: readonly ValueText[];
  readonly marks: readonly IssueMark[];
}

export interface Location {
  readonly index: number;
  readonly occupied: boolean;
}

export interface TextRange {
  readonly start: number;
  readonly end: number;
}

export interface Selected extends ValuePlace, TextRange {}

export interface Marked {
  readonly text: string;
  readonly idx: number;
}

export type Typed = (place: ValuePlace) => string | undefined;

export interface Span {
  readonly segment: Segment;
  readonly start: number;
  readonly end: number;
}

export interface MarkRange extends TextRange {
  readonly kind: MarkKind;
}
