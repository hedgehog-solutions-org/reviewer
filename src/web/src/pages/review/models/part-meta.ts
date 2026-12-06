import BookDocument from '@domain/book';
import type { Part } from '@typings/book';

class PartMeta {
  static of(part: Part, done: ReadonlySet<string>): string {
    const ticked = BookDocument.doneIn(part.records, done);

    // WHY: the heading shows the title beside this line: the same name is not said twice.
    const place = part.place?.trim() === (part.title || part.id).trim() ? '' : part.place;

    return [place, BookDocument.partYears(part), `${ticked} / ${part.records.length}`]
      .filter(Boolean)
      .join(' · ');
  }
}

export default PartMeta;
