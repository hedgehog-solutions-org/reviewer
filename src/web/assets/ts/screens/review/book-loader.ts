// The books of the open folder: listing them, opening one, and keeping its entry in the
// list in step with what is done in it.
import BookDocument from '../../domain/book.js';
import type BookRenderer from './book-renderer.js';
import type { IssueCursor } from './issue-cursor.js';
import type Panel from './panel.js';
import type RecordSelector from './record-selector.js';
import type ReviewContext from './review-context.js';

export default class BookLoader {
  constructor(
    private readonly ctx: ReviewContext,
    private readonly renderer: BookRenderer,
    private readonly selector: RecordSelector,
    private readonly cursor: IssueCursor,
    private readonly panel: Panel,
  ) {}

  async loadList(): Promise<void> {
    const answer = await this.ctx.api.books();
    this.ctx.state.books = answer.ok ? answer.data : [];
  }

  // Keep the open book's entry in the list in step with its ticks and statuses.
  progressChanged(): void {
    const { entry, document } = this.ctx.state;
    if (!entry || !document) return;
    const progress = document.progress(this.ctx.state.done);
    entry.records = progress.records;
    entry.done = progress.done;
    entry.parts = progress.parts;
    entry.status = progress.status;
    this.renderer.updatePartHeads();
  }

  // Marks were added, removed or typed away: count them again and redraw the panel.
  issuesChanged(): void {
    const { entry } = this.ctx.state;
    if (entry) entry.issues = this.ctx.els.marks().length;
    this.panel.update();
  }

  // Open the book at `index` of the list. `record` is where to land: a place in the book,
  // or a record's id. False when the book cannot be opened.
  async open(index: number, record: number | string = 0): Promise<boolean> {
    const { state } = this.ctx;
    const entry = state.books[index];
    if (!entry || entry.error) return false;
    const answer = await this.ctx.api.book(entry.id);
    if (!answer.ok) {
      const reason = this.ctx.messages.refusal(answer);
      this.ctx.banner.show(this.ctx.i18n.t('cannotOpen', { name: entry.name, reason }), true);
      return false;
    }
    const { book, version, done } = answer.data;
    const reopened = state.document !== null && index === state.bookIndex; // read again
    state.bookIndex = index;
    state.bookId = entry.id;
    state.document = new BookDocument(book);
    state.version = version;
    // Parts start folded. A book with a single part has nothing to choose between, and a
    // remembered place is where the reviewer wants to be: those are shown unfolded.
    if (!reopened) {
      const [only] = book.parts;
      state.open = new Set(book.parts.length === 1 && only ? [only.id] : []);
    }
    state.done = new Set(done);
    this.progressChanged();
    this.cursor.slot = null;
    this.renderer.render();
    this.ctx.els.transcript.scrollTop = 0;
    state.recordIndex = -1;
    const place = typeof record === 'string' ? state.document.indexOf(record) : record;
    const known = typeof record === 'string' && place !== -1;
    const last = state.document.entries.length - 1;
    this.selector.select(Math.min(Math.max(place, 0), last), known || reopened);
    this.issuesChanged();
    return true;
  }

  // The same book read again from disk, at the same record: after a conflict.
  reopen(): Promise<boolean> {
    return this.open(this.ctx.state.bookIndex, this.ctx.state.recordIndex);
  }
}
