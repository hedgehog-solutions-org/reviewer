// Drawing the open book: the parts one after another, each a heading with its records
// folded under it. A part is unfolded by a click on its heading, or when something lands
// in it: the next issue, the next record after a tick, the place where the reviewer stopped.
import Dom from '../../core/dom.js';
import BookDocument, { type Part } from '../../domain/book.js';
import type { Translator } from '../../i18n/translator.js';
import type ReviewElements from './review-elements.js';
import type ReviewState from './review-state.js';
import PartHeading from './views/part-heading.js';
import RecordCard from './views/record-card.js';

export default class BookRenderer {
  constructor(
    private readonly els: ReviewElements,
    private readonly state: ReviewState,
    private readonly i18n: Translator,
  ) {}

  render(): void {
    const { document } = this.state;
    if (!document) return;
    let index = 0;
    const sections = document.parts.map((part) => {
      const heading = PartHeading.create(part, this.meta(part), this.i18n);
      heading.body.append(...part.records.map((record) => {
        const done = this.state.done.has(record.id);
        const card = RecordCard.create(part, record, index, done, this.i18n);
        index += 1;
        return card.element;
      }));
      heading.setOpen(this.state.open.has(part.id));
      return heading.element;
    });
    this.els.transcript.replaceChildren(...sections);
    if (!sections.length) this.showEmpty(this.i18n.t('noRecords'));
  }

  showEmpty(message: string): void {
    this.els.transcript.replaceChildren(Dom.make('div', 'transcript__empty', message));
  }

  clear(): void {
    this.els.transcript.replaceChildren();
  }

  setPartOpen(partId: string, open: boolean): void {
    if (open) this.state.open.add(partId);
    else this.state.open.delete(partId);
    const heading = this.els.partHeading(partId);
    heading?.setOpen(open);
  }

  togglePart(partId: string): void {
    this.setPartOpen(partId, !this.state.open.has(partId));
  }

  // Unfold the part that holds the record at `index`, so that it can be seen.
  revealRecord(index: number): void {
    const entry = this.state.document?.entries[index];
    if (entry && !this.state.open.has(entry.part.id)) this.setPartOpen(entry.part.id, true);
  }

  updatePartHeads(): void {
    this.els.partHeadings().forEach((heading) => {
      const part = this.state.document?.part(heading.partId);
      if (part) heading.setMeta(this.meta(part));
    });
  }

  // The status switches show what the parts say: after a refusal or a reload.
  showStatuses(): void {
    this.els.partHeadings().forEach((heading) => {
      const part = this.state.document?.part(heading.partId);
      if (part) heading.setStatus(BookDocument.statusOf(part));
    });
  }

  // What a part's heading says after its title: its place and years when it has its
  // own, then how many of its records are ticked as done, out of how many.
  private meta(part: Part): string {
    const done = BookDocument.doneIn(part.records, this.state.done);
    return [part.place, BookDocument.partYears(part), `${done} / ${part.records.length}`]
      .filter(Boolean)
      .join(' · ');
  }
}
