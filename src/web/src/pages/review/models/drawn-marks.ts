import type { SyncView } from '@typings/sync';
import type { Translator } from '@i18n/translator';
import ItemLines, { type ItemLine } from '@models/history/item-lines';
import LocalEdges, { type LocalEdge } from './local-edges';
import RecordMarks, { type RecordMark } from './record-marks';

export interface ItemMarks {
  readonly mark: RecordMark | null;
  readonly line: ItemLine | null;
  readonly note: string | null;
  readonly edge: LocalEdge | null;
}

export interface MarksOf {
  record(id: string): ItemMarks;
  part(id: string): ItemMarks;
}

interface Drawn {
  readonly signature: string;
  readonly marks: ItemMarks;
}

export const NO_MARKS: ItemMarks = {
  mark: null, line: null, note: null, edge: null,
};

const NONE = JSON.stringify(NO_MARKS);

class DrawnMarks {
  private drawn = new Map<string, Drawn>();

  private language: string | null = null;

  private bookId: string | null = null;

  of(
    view: SyncView | null,
    i18n: Translator,
    dates: (iso: string) => string,
    bookId: string,
  ): MarksOf {
    // WHY: another language, or another book (its ids shared), draws every card again.
    if (this.language !== i18n.language || this.bookId !== bookId) {
      this.drawn = new Map();
    }

    this.language = i18n.language;
    this.bookId = bookId;
    const marks = new RecordMarks(view, i18n);
    const lines = new ItemLines(view, i18n, dates);
    const edges = new LocalEdges(view, i18n);

    return {
      record: (id) => this.kept(`record:${id}`, {
        mark: marks.forRecord(id),
        line: lines.forRecord(id),
        note: marks.noteOf(id),
        edge: edges.forRecord(id),
      }),
      part: (id) => this.kept(`part:${id}`, {
        mark: marks.forPart(id), line: lines.forPart(id), note: null, edge: edges.forPart(id),
      }),
    };
  }

  // WHY: the same marks give back the same object, so a card whose marks did not change is skipped.
  private kept(key: string, marks: ItemMarks): ItemMarks {
    const signature = JSON.stringify(marks);

    if (signature === NONE) {
      return NO_MARKS;
    }

    const before = this.drawn.get(key);

    if (before?.signature === signature) {
      return before.marks;
    }

    this.drawn.set(key, { signature, marks });

    return marks;
  }
}

export default DrawnMarks;
