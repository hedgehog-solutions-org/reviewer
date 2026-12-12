import { describe, expect, it } from 'vitest';
import ReleaseNotesModel, { NoteKind, SpanKind } from '@pages/home/models/release-notes';
import type { Note, Span } from '@pages/home/types/release-notes';
import changelog from '../../../../../CHANGELOG.md?raw';

// WHY: a release's notes are its section of the changelog, as the Release workflow cuts it out.
const sectionOf = (version: string): string => {
  const start = changelog.indexOf(`## [${version}]`);
  const body = changelog.slice(changelog.indexOf('\n', start) + 1);
  const end = body.search(/^## \[/m);

  return end < 0 ? body : body.slice(0, end);
};

const textOf = (spans: readonly Span[]): string => spans.map((span) => {
  if (span.kind === SpanKind.Text || span.kind === SpanKind.Code) {
    return span.text;
  }

  return textOf(span.spans);
}).join('');

const text = (value: string): Span => ({ kind: SpanKind.Text, text: value });
const plain = (value: string): Note => ({ kind: NoteKind.Paragraph, spans: [text(value)] });
const headings = (notes: Note[]) => notes.filter((note) => note.kind === NoteKind.Heading);

const lists = (notes: Note[]) => notes.flatMap(
  (note) => (note.kind === NoteKind.List ? [note] : []),
);

describe('ReleaseNotesModel', () => {
  describe('the changelog\'s own sections', () => {
    it('reads 1.1.0 as its three headings, each over a list', () => {
      const notes = ReleaseNotesModel.parse(sectionOf('1.1.0'));

      expect(notes.map((note) => note.kind)).toEqual([
        NoteKind.Heading, NoteKind.List,
        NoteKind.Heading, NoteKind.List,
        NoteKind.Heading, NoteKind.List,
      ]);

      expect(headings(notes).map((note) => textOf(note.spans))).toEqual(['Added', 'Changed', 'Fixed']);
    });

    it('joins a bullet whose text wraps over several lines into one item', () => {
      const [added] = lists(ReleaseNotesModel.parse(sectionOf('1.1.0')));
      expect(added?.items).toHaveLength(10);

      expect(textOf(added!.items[0]!)).toBe('Repositories. Find a book or a record in a shared repository and download it. '
        + 'Send your corrections with Push and take in what others wrote with Pull. A moderator reviews what you '
        + 'send, record by record. Publish sends a book of your own. Only transcripts are sent, never scans.');
    });

    it('draws bold and code as they are marked', () => {
      const [added] = lists(ReleaseNotesModel.parse(sectionOf('1.1.0')));
      expect(added!.items[0]![0]).toEqual({ kind: SpanKind.Strong, spans: [text('Repositories.')] });

      expect(added!.items[7]).toEqual([text('A transcript may be named '), { kind: SpanKind.Code, text: '<id>.json' },
        text(', after the book\'s '), { kind: SpanKind.Code, text: 'id' }, text('.')]);
    });

    it('reads 1.0.0 as a paragraph and a list under its heading', () => {
      const notes = ReleaseNotesModel.parse(sectionOf('1.0.0'));

      expect(notes.map((note) => note.kind))
        .toEqual([NoteKind.Paragraph, NoteKind.Heading, NoteKind.List]);

      expect(notes[0]).toEqual({ kind: NoteKind.Paragraph, spans: [text('The first public release.')] });
    });
  });

  describe('links', () => {
    it('makes a link of a web address', () => {
      expect(ReleaseNotesModel.parse('See [the manual](https://example.org/manual).')).toEqual([{
        kind: NoteKind.Paragraph,
        spans: [text('See '), { kind: SpanKind.Link, href: 'https://example.org/manual', spans: [text('the manual')] },
          text('.')],
      }]);
    });

    it.each(['[x](javascript:alert(1))', '[x](file:///etc/passwd)', '[x](/relative)'])(
      'keeps a link to anything but a web address as its text: %s',
      (markdown) => {
        expect(ReleaseNotesModel.parse(markdown)).toEqual([plain(markdown)]);
      },
    );

    it('reads bold inside a link and a link inside bold', () => {
      const [note] = ReleaseNotesModel.parse('**see [the `x` page](https://example.org)**');

      expect(note).toEqual({
        kind: NoteKind.Paragraph,
        spans: [{
          kind: SpanKind.Strong,
          spans: [text('see '), {
            kind: SpanKind.Link,
            href: 'https://example.org',
            spans: [text('the '), { kind: SpanKind.Code, text: 'x' }, text(' page')],
          }],
        }],
      });
    });
  });

  describe('what it does not know', () => {
    it('keeps markup it does not read, and markers left open, as plain text', () => {
      const markdown = '<script>alert(1)</script> _em_ ~~gone~~ **open `tick > 1';
      expect(ReleaseNotesModel.parse(markdown)).toEqual([plain(markdown)]);
    });

    it('reads Windows line ends, and nothing at all as no notes', () => {
      expect(ReleaseNotesModel.parse('### Added\r\n\r\n- one\r\n- two\r\n')).toEqual([
        { kind: NoteKind.Heading, spans: [text('Added')] },
        { kind: NoteKind.List, items: [[text('one')], [text('two')]] },
      ]);

      expect(ReleaseNotesModel.parse('')).toEqual([]);
      expect(ReleaseNotesModel.parse('\n \n')).toEqual([]);
    });

    it('a line after a list that is not indented is still the item\'s, as a paragraph needs a blank line first', () => {
      expect(ReleaseNotesModel.parse('- one\ntwo')).toEqual([{ kind: NoteKind.List, items: [[text('one two')]] }]);
    });

    it('a paragraph followed by a list is two notes', () => {
      expect(ReleaseNotesModel.parse('Before:\n- one').map((note) => note.kind)).toEqual([NoteKind.Paragraph, NoteKind.List]);
    });
  });
});
