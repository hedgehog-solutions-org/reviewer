// Writing edited values to the server, one at a time and in order.
import type { ValueChange } from '../../api/types.js';
import RecordValues from '../../domain/record-values.js';
import type BookLoader from './book-loader.js';
import type { IssueCursor } from './issue-cursor.js';
import Messages from './messages.js';
import ValueField from './views/value-field.js';
import type ReviewContext from './review-context.js';

// A save's outcome; `reason` says, as a sentence, why it was refused.
export interface SaveResult {
  readonly ok: boolean;
  readonly reason?: string;
}

const SAVED: SaveResult = { ok: true };

export class ValueSaver {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly ctx: ReviewContext,
    private readonly books: BookLoader,
    private readonly cursor: IssueCursor,
  ) {}

  // Resolves once every save asked for so far is written (or refused).
  saved(): Promise<unknown> {
    return this.queue;
  }

  // Save `field` after the saves before it. With `guard`, a refused save is only reported:
  // the typed text stays, no banner, no reload. That is for leaving the screen, where the
  // person is asked what to do with the edit.
  save(field: ValueField, guard = false): Promise<SaveResult> {
    const job = this.queue.then(() => this.saveNow(field, guard));
    this.queue = job.catch(() => {});
    return job;
  }

  // Save the value being edited, then wait until everything is written.
  async flush(): Promise<void> {
    const field = ValueField.focused();
    if (field) this.save(field).catch(() => {});
    await this.queue;
  }

  // The page is going away (reload, closing the tab) with the caret still in a value: send
  // it without waiting for an answer.
  saveOnLeaving(): void {
    const field = ValueField.focused();
    if (field && this.ctx.state.document && field.changed) {
      this.ctx.api.saveValueOnLeaving(this.ctx.state.bookId, this.changeOf(field, field.text));
    }
  }

  private changeOf(field: ValueField, value: string): ValueChange {
    const entry = this.ctx.state.document?.entries[field.record];
    return {
      version: this.ctx.state.version, record: entry?.record.id ?? '', key: field.key, value,
    };
  }

  private async saveNow(field: ValueField, guard: boolean): Promise<SaveResult> {
    if (!field.connected) return SAVED;
    const { state } = this.ctx;
    const { text } = field;
    const { document } = state;
    if (!field.changed) {
      if (!field.focused) { // tidy stray markup
        field.render(text);
        this.cursor.highlight();
      }
      return SAVED;
    }
    let answer;
    try {
      answer = await this.ctx.api.saveValue(state.bookId, this.changeOf(field, text));
    } catch {
      if (!guard) this.ctx.banner.show(this.ctx.i18n.t('notSavedRetry'), true);
      return { ok: false, reason: `${this.ctx.i18n.t('notRespondingShort')}.` };
    }
    if (state.document !== document) return SAVED; // another book was opened meanwhile
    if (answer.ok) {
      state.version = answer.data.version;
      const entry = state.document?.entries[field.record];
      if (entry) new RecordValues(entry.record).set(field.key, text);
      field.markSaved(text);
      if (!field.focused) field.render(text);
      this.books.issuesChanged();
      return SAVED;
    }
    if (answer.conflict) {
      if (!guard) {
        this.ctx.banner.show(this.ctx.i18n.t('conflictEdit'), true);
        await this.books.reopen();
      }
      return { ok: false, reason: this.ctx.i18n.t('conflictReason') };
    }
    const reason = this.ctx.messages.refusal(answer);
    if (!guard) {
      this.ctx.banner.show(this.ctx.i18n.t('notSaved', { reason }), true);
      field.revert();
    }
    return { ok: false, reason: Messages.asSentence(reason) };
  }
}
