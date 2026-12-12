import type { NoteKind, SpanKind } from '../models/release-notes';

export interface TextSpan {
  readonly kind: SpanKind.Text;
  readonly text: string;
}

export interface CodeSpan {
  readonly kind: SpanKind.Code;
  readonly text: string;
}

export interface StrongSpan {
  readonly kind: SpanKind.Strong;
  readonly spans: readonly Span[];
}

export interface LinkSpan {
  readonly kind: SpanKind.Link;
  readonly href: string;
  readonly spans: readonly Span[];
}

export type Span = TextSpan | CodeSpan | StrongSpan | LinkSpan;

export interface HeadingNote {
  readonly kind: NoteKind.Heading;
  readonly spans: readonly Span[];
}

export interface ParagraphNote {
  readonly kind: NoteKind.Paragraph;
  readonly spans: readonly Span[];
}

export interface ListNote {
  readonly kind: NoteKind.List;
  readonly items: readonly (readonly Span[])[];
}

export type Note = HeadingNote | ParagraphNote | ListNote;
