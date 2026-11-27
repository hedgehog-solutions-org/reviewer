// What the reviewer says about the review itself: a record ticked as done (kept beside the
// transcript, in .done.json) and a part's status (written into t.json like an edit).
import type { Answer } from '../../api/answer.js';
import type { DonePayload, VersionPayload } from '../../api/types.js';
import type { PartStatus } from '../../domain/book.js';
import type BookLoader from './book-loader.js';
import type BookRenderer from './book-renderer.js';
import type Panel from './panel.js';
import type RecordSelector from './record-selector.js';
import type { ValueSaver } from './value-saver.js';
import type RecordCard from './views/record-card.js';
import type ReviewContext from './review-context.js';

export default class ReviewProgress {
  constructor(
    private readonly ctx: ReviewContext,
    private readonly books: BookLoader,
    private readonly renderer: BookRenderer,
    private readonly saver: ValueSaver,
    private readonly selector: RecordSelector,
    private readonly panel: Panel,
  ) {}

  // Tick or untick a record. A ticked record is greyed and the list moves down by one
  // card, so the next record takes its place under the eyes.
  async setDone(card: RecordCard): Promise<void> {
    const { state } = this.ctx;
    const record = state.document?.entries[card.index]?.record;
    if (!record) return;
    const done = card.ticked;
    const { document } = state;
    let answer: Answer<DonePayload> | null = null;
    try {
      answer = await this.ctx.api.setRecordDone(state.bookId, { record: record.id, done });
    } catch {
      // reported below
    }
    if (state.document !== document) return; // another book was opened meanwhile
    if (!answer?.ok) {
      card.untick();
      this.ctx.banner.show(this.ctx.messages.notSaved(answer), true);
      return;
    }
    state.done = new Set(answer.data.done);
    this.books.progressChanged();
    this.panel.update();
    card.setDone(done);
    const next = this.ctx.els.recordCard(card.index + 1); // in this part or the one after
    if (done && next) {
      this.selector.select(next.index);
      this.ctx.els.transcript.scrollBy({ top: next.top - card.top, behavior: 'smooth' });
    }
  }

  // Draft or done, for one part of the book.
  async setStatus(partId: string, status: PartStatus): Promise<void> {
    await this.saver.flush();
    const { state } = this.ctx;
    const { document } = state;
    if (!document) return;
    let answer: Answer<VersionPayload> | null = null;
    try {
      const change = { version: state.version, part: partId, status };
      answer = await this.ctx.api.setPartStatus(state.bookId, change);
    } catch {
      // reported below
    }
    if (state.document !== document) return; // another book was opened meanwhile
    if (answer?.ok) {
      state.version = answer.data.version;
      const part = document.part(partId);
      if (part) part.status = status;
      this.books.progressChanged();
    } else if (answer?.conflict) {
      this.ctx.banner.show(this.ctx.i18n.t('conflictStatus'), true);
      await this.books.reopen();
    } else {
      this.ctx.banner.show(this.ctx.messages.notSaved(answer), true);
    }
    this.renderer.showStatuses(); // also puts a refused one back, or shows the reloaded ones
    this.panel.renderBooks();
    this.panel.update();
  }
}
