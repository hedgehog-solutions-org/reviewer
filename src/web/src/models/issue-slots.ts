import type { BookEntry } from '@domain/book';
import type BookDocument from '@domain/book';
import { RecordKey } from '@domain/book';
import Direction from '@domain/direction';
import { MarkKind, MarkedText, type Segment } from '@domain/marked-text';
import RecordValues from '@domain/record-values';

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

const same = (a: ValuePlace, b: ValuePlace): boolean => a.record === b.record && a.key === b.key;

const isMark = (segment: Segment): boolean => segment.kind !== MarkKind.Text;

interface Span {
  readonly segment: Segment;
  readonly start: number;
  readonly end: number;
}

const spansOf = (text: string): Span[] => {
  let at = 0;

  return MarkedText.parse(text).map((segment) => {
    const start = at;
    at += segment.text.length;

    return { segment, start, end: at };
  });
};

const markSpans = (text: string): Span[] => spansOf(text).filter((span) => isMark(span.segment));

const marksOf = (value: ValueText, ordinal: number): IssueMark[] => MarkedText.parse(value.text)
  .filter(isMark)
  .map((segment, idx) => ({
    record: value.record, key: value.key, idx, kind: segment.kind, value: ordinal,
  }));

export const valuesOf = (
  document: BookDocument,
  typed: Typed,
): ValueText[] => document.entries.flatMap(({ part, record }, index) => {
  const values = new RecordValues(record);
  const keys = [RecordKey.No, RecordKey.Date, ...part.fields.map(RecordValues.fieldKey)];

  return keys.map((key) => {
    const place = { record: index, key };

    return { ...place, text: typed(place) ?? values.get(key) };
  });
});

export const slotsOf = (values: readonly ValueText[]): Slots => ({
  values,
  marks: values.flatMap(marksOf),
});

export const retyped = (slots: Slots, place: ValuePlace, text: string): Slots => {
  const ordinal = slots.values.findIndex((value) => same(value, place));
  const before = slots.values[ordinal];

  if (!before || before.text === text) {
    return slots;
  }

  const value = { ...before, text };
  const values = slots.values.map((each, i) => (i === ordinal ? value : each));
  const others = (mark: IssueMark) => mark.value !== ordinal;
  const at = slots.marks.findIndex((mark) => mark.value >= ordinal);
  const head = at === -1 ? slots.marks : slots.marks.slice(0, at);
  const tail = at === -1 ? [] : slots.marks.slice(at).filter(others);

  return { values, marks: [...head, ...marksOf(value, ordinal), ...tail] };
};

export const textAt = (slots: Slots, place: ValuePlace): string => slots.values.find((value) => same(value, place))?.text ?? '';

export const slotOf = (mark: IssueMark, vacant = false): Slot => ({
  record: mark.record, key: mark.key, idx: mark.idx, vacant,
});

export const markAt = (slots: Slots, slot: Slot | null): IssueMark | null => {
  if (!slot || slot.vacant) {
    return null;
  }

  return slots.marks.find((mark) => same(mark, slot) && mark.idx === slot.idx) ?? null;
};

export const locate = (slots: Slots, current: Slot | null): Location => {
  const value = current ? slots.values.findIndex((each) => same(each, current)) : -1;

  if (!current || value === -1) {
    return { index: 0, occupied: false };
  }

  const { marks } = slots;
  const at = marks.findIndex((mark) => mark.value === value && mark.idx === current.idx);

  if (at !== -1) {
    return { index: at, occupied: !current.vacant };
  }

  const after = marks.findIndex((mark) => mark.value > value);

  return { index: after === -1 ? marks.length : after, occupied: false };
};

export const next = (
  slots: Slots,
  current: Slot | null,
  direction: Direction,
): IssueMark | undefined => {
  const { index, occupied } = locate(slots, current);

  return slots.marks[direction === Direction.Forward ? index + Number(occupied) : index - 1];
};

export const position = (slots: Slots, current: Slot | null): number => {
  const { index, occupied } = locate(slots, current);

  return index + Number(occupied);
};

export const afterDismiss = (slot: Slot): Slot => ({ ...slot, vacant: true });

export const caretSlot = (
  place: ValuePlace,
  text: string,
  offset: number,
  spanStart: number | null,
  until = offset,
): Slot => {
  const spans = markSpans(text);

  // WHY: where two marks touch, the offset is in both: the mark holding the caret on the page wins.
  const hosting = spans.findIndex(({ start, end }) => (
    start === spanStart && start <= offset && offset <= end
  ));

  const inside = hosting !== -1 ? hosting : spans.findIndex(({ start, end }) => (
    (start < offset && offset < end) || (offset < until && start <= offset && until <= end)
  ));

  if (inside !== -1) {
    return { ...place, idx: inside, vacant: false };
  }

  const before = spans.filter((span) => span.start < offset).length;

  return { ...place, idx: before, vacant: true };
};

export interface MarkRange extends TextRange {
  readonly kind: MarkKind;
}

export const markRange = (text: string, idx: number): MarkRange | null => {
  const span = markSpans(text)[idx];

  return span ? { start: span.start, end: span.end, kind: span.segment.kind } : null;
};

export const markable = (
  range: TextRange,
  text: string,
): boolean => markSpans(text).every(({ start, end }) => (
  range.start === range.end
    ? range.start <= start || range.start >= end
    : range.end <= start || range.start >= end
));

export const dismissed = (text: string, idx: number): string => {
  let seen = -1;

  return MarkedText.serialize(MarkedText.parse(text).map((segment) => {
    if (!isMark(segment)) {
      return segment;
    }

    seen += 1;

    return seen === idx ? { kind: MarkKind.Text, text: segment.text } : segment;
  }));
};

const cut = (spans: readonly Span[], from: number, to: number): Segment[] => spans
  .filter((span) => span.end > from && span.start < to)
  .map(({ segment, start }) => ({
    kind: segment.kind,
    text: segment.text.slice(Math.max(from - start, 0), Math.max(to - start, 0)),
  }));

export const marked = (text: string, range: TextRange, kind: MarkKind): Marked | null => {
  const spans = spansOf(text);
  const shown = spans.map((span) => span.segment.text).join('');
  const chosen = shown.slice(range.start, range.end);

  if (!markable(range, text)) {
    return null;
  }

  if (kind !== MarkKind.Unreadable && !chosen.trim()) {
    return null;
  }

  const inside = kind === MarkKind.Unreadable ? MarkedText.UNREADABLE : chosen;

  const segments = [
    ...cut(spans, 0, range.start),
    { kind, text: inside },
    ...cut(spans, range.end, shown.length),
  ];

  const idx = markSpans(text).filter((span) => span.start < range.start).length;

  return { text: MarkedText.serialize(segments), idx };
};

export const countedBooks = (
  books: readonly BookEntry[],
  bookIndex: number,
  total: number,
): BookEntry[] => books.map((book, i) => (i === bookIndex && book.issues !== total
  ? { ...book, issues: total }
  : book));
