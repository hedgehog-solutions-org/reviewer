// What the reviewer does in the transcript itself: selecting, typing in values, ticking,
// folding parts.
import Dom from '../../core/dom.js';
import Enums from '../../core/enums.js';
import { PartStatus } from '../../domain/book.js';
import type BookLoader from './book-loader.js';
import type BookRenderer from './book-renderer.js';
import type { IssueCursor } from './issue-cursor.js';
import type Panel from './panel.js';
import type RecordSelector from './record-selector.js';
import type ReviewProgress from './review-progress.js';
import type { ValueSaver } from './value-saver.js';
import PartHeading from './views/part-heading.js';
import RecordCard from './views/record-card.js';
import ValueField from './views/value-field.js';
import type ReviewContext from './review-context.js';

export default class TranscriptEditing {
  constructor(
    private readonly ctx: ReviewContext,
    private readonly cursor: IssueCursor,
    private readonly books: BookLoader,
    private readonly renderer: BookRenderer,
    private readonly saver: ValueSaver,
    private readonly selector: RecordSelector,
    private readonly progress: ReviewProgress,
    private readonly panel: Panel,
  ) {}

  bind(): void {
    const { transcript } = this.ctx.els;
    transcript.addEventListener('mousedown', (event) => {
      const card = RecordCard.around(event.target);
      if (card) this.selector.select(card.index);
    });
    transcript.addEventListener('focusin', (event) => {
      const field = ValueField.around(event.target);
      if (field) this.selector.select(field.record);
    });
    transcript.addEventListener('focusout', (event) => {
      const field = ValueField.around(event.target);
      if (field && !this.ctx.state.leaving) this.saver.save(field).catch(() => {});
    });
    transcript.addEventListener('keydown', (event) => this.onKeyDown(event));
    transcript.addEventListener('change', (event) => this.onChange(event));
    transcript.addEventListener('click', (event) => this.togglePart(event));
    transcript.addEventListener('paste', (event) => TranscriptEditing.onPaste(event));
    transcript.addEventListener('drop', (event) => event.preventDefault());
    // No bold/italic/underline: they would wrap marks in other elements.
    transcript.addEventListener('beforeinput', (event) => {
      if (event.inputType.startsWith('format')) event.preventDefault();
    });
    // Typing can create or destroy marks' text: keep the count live.
    transcript.addEventListener('input', () => this.books.issuesChanged());
    document.addEventListener('selectionchange', () => {
      const selection = getSelection();
      if (selection) this.cursor.follow(selection);
      this.panel.updateButtons();
    });
  }

  // A click on a part's heading (not on its status switch) folds or unfolds the part.
  private togglePart(event: Event): void {
    const heading = PartHeading.around(event.target);
    if (!heading || !Dom.closest(event, '.part__head') || Dom.closest(event, '.part__status')) {
      return;
    }
    this.renderer.togglePart(heading.partId);
  }

  private onKeyDown(event: KeyboardEvent): void {
    const onHead = event.target instanceof Element && event.target.matches('.part__head');
    if (onHead && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      this.togglePart(event);
      return;
    }
    const field = ValueField.around(event.target);
    if (!field) return;
    if (event.key === 'Enter' && !event.altKey) { // a value is one line: Enter is done
      event.preventDefault();
      field.blur();
    } else if (event.key === 'Escape') { // put back what is saved
      event.preventDefault();
      field.revert();
      field.blur();
      this.books.issuesChanged();
    }
  }

  private onChange(event: Event): void {
    const card = RecordCard.around(event.target);
    if (card && Dom.closest(event, '.record__tick')) this.progress.setDone(card).catch(() => {});
    const status = Dom.closest<HTMLSelectElement>(event, '.part__status');
    const heading = PartHeading.around(event.target);
    if (status && heading) {
      const value = Enums.parse(PartStatus, status.value) ?? PartStatus.Draft;
      this.progress.setStatus(heading.partId, value).catch(() => {});
    }
  }

  // Pasted text is one line of plain text.
  private static onPaste(event: ClipboardEvent): void {
    if (!ValueField.around(event.target)) return;
    event.preventDefault();
    const text = (event.clipboardData?.getData('text/plain') ?? '').replace(/\s+/g, ' ');
    document.execCommand('insertText', false, text);
  }
}
