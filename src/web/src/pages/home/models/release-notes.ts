import type { Note, Span } from '../types/release-notes';

export enum NoteKind {
  Heading = 'heading',
  Paragraph = 'paragraph',
  List = 'list',
}

export enum SpanKind {
  Text = 'text',
  Code = 'code',
  Strong = 'strong',
  Link = 'link',
}

const HEADING = /^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const ITEM = /^ {0,3}[-*+]\s+(.*)$/;
const LINK = /^\[([^\]]*)\]\((https?:\/\/[^\s()]+)\)/;
const STRONG = '**';
const CODE = '`';

const joined = (spans: Span[], text: string): Span[] => {
  const last = spans[spans.length - 1];

  if (last?.kind === SpanKind.Text) {
    return [...spans.slice(0, -1), { kind: SpanKind.Text, text: last.text + text }];
  }

  return [...spans, { kind: SpanKind.Text, text }];
};

// WHY: what is not code, bold or a web link is kept as the text it is, never as markup.
const spansOf = (text: string): Span[] => {
  let spans: Span[] = [];
  let at = 0;

  while (at < text.length) {
    const rest = text.slice(at);
    const codeEnd = rest.startsWith(CODE) ? rest.indexOf(CODE, 1) : -1;
    const strongEnd = rest.startsWith(STRONG) ? rest.indexOf(STRONG, 2) : -1;
    const link = rest.startsWith('[') ? LINK.exec(rest) : null;

    if (codeEnd > 1) {
      spans = [...spans, { kind: SpanKind.Code, text: rest.slice(1, codeEnd) }];
      at += codeEnd + 1;
    } else if (strongEnd > 2) {
      spans = [...spans, { kind: SpanKind.Strong, spans: spansOf(rest.slice(2, strongEnd)) }];
      at += strongEnd + 2;
    } else if (link?.[1] && link[2]) {
      spans = [...spans, { kind: SpanKind.Link, href: link[2], spans: spansOf(link[1]) }];
      at += link[0].length;
    } else {
      spans = joined(spans, rest.charAt(0));
      at += 1;
    }
  }

  return spans;
};

interface Reading {
  readonly notes: Note[];
  readonly lines: string[];
  readonly items: string[];
}

const flushed = ({ notes, lines, items }: Reading): Note[] => {
  if (items.length > 0) {
    return [...notes, { kind: NoteKind.List, items: items.map(spansOf) }];
  }

  if (lines.length > 0) {
    return [...notes, { kind: NoteKind.Paragraph, spans: spansOf(lines.join(' ')) }];
  }

  return notes;
};

const EMPTY: Reading = { notes: [], lines: [], items: [] };

const read = (reading: Reading, line: string): Reading => {
  const heading = HEADING.exec(line);
  const item = ITEM.exec(line);
  const text = line.trim();

  if (!text) {
    return { ...EMPTY, notes: flushed(reading) };
  }

  if (heading) {
    const spans = spansOf(heading[1] ?? '');

    return { ...EMPTY, notes: [...flushed(reading), { kind: NoteKind.Heading, spans }] };
  }

  if (item) {
    const notes = reading.lines.length > 0 ? flushed(reading) : reading.notes;
    const items = reading.lines.length > 0 ? [] : reading.items;

    return { notes, lines: [], items: [...items, item[1] ?? ''] };
  }

  if (reading.items.length > 0) {
    const last = reading.items.length - 1;
    const items = reading.items.map((said, index) => (index === last ? `${said} ${text}` : said));

    return { ...reading, items };
  }

  return { ...reading, lines: [...reading.lines, text] };
};

const ReleaseNotesModel = {
  parse: (markdown: string): Note[] => flushed(
    markdown.replace(/\r\n?/g, '\n').split('\n').reduce(read, EMPTY),
  ),
};

export default ReleaseNotesModel;
