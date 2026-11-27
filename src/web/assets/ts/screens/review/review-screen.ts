// The review screen: the scan and the transcript of one folder of books. It builds its
// parts and is what the rest of the page sees of it: bind, enter, canLeave, leave.
import type ReviewerApi from '../../api/reviewer-api.js';
import type { AppState, BookEntry } from '../../api/types.js';
import Direction from '../../core/direction.js';
import { MarkKind } from '../../domain/marked-text.js';
import type { Translator } from '../../i18n/translator.js';
import Banner from './banner.js';
import BookLoader from './book-loader.js';
import BookRenderer from './book-renderer.js';
import Divider from './divider.js';
import { IssueCursor } from './issue-cursor.js';
import IssueNavigator from './issue-navigator.js';
import LeaveDialog from './leave-dialog.js';
import Messages from './messages.js';
import Panel from './panel.js';
import PositionKeeper from './position-keeper.js';
import RecordSelector from './record-selector.js';
import ReviewElements from './review-elements.js';
import type ReviewContext from './review-context.js';
import ReviewProgress from './review-progress.js';
import ReviewState from './review-state.js';
import ScanViewer from './scan-viewer.js';
import Shortcuts from './shortcuts.js';
import TranscriptEditing from './transcript-editing.js';
import { ValueSaver } from './value-saver.js';
import ValueField from './views/value-field.js';

export default class ReviewScreen {
  private readonly els = new ReviewElements();

  private readonly state = new ReviewState();

  private readonly cursor = new IssueCursor(this.els);

  private readonly banner = new Banner(this.els);

  private readonly renderer: BookRenderer;

  private readonly panel: Panel;

  private readonly scan: ScanViewer;

  private readonly divider: Divider;

  private readonly position: PositionKeeper;

  private readonly books: BookLoader;

  private readonly saver: ValueSaver;

  private readonly issues: IssueNavigator;

  private readonly dialog = new LeaveDialog(this.els);

  private readonly bindings: readonly { bind(): void }[];

  constructor(api: ReviewerApi, private readonly i18n: Translator) {
    const { els, state, cursor } = this;
    const ctx: ReviewContext = {
      api, els, state, i18n, banner: this.banner, messages: new Messages(i18n),
    };
    this.renderer = new BookRenderer(els, state, i18n);
    this.panel = new Panel(els, state, cursor, i18n);
    this.scan = new ScanViewer(els, state, i18n);
    this.divider = new Divider(els, api, this.scan);
    this.position = new PositionKeeper(api, state);
    const { renderer, panel, scan } = this;
    const selector = new RecordSelector(els, state, renderer, this.position, scan);
    this.books = new BookLoader(ctx, renderer, selector, cursor, panel);
    const { books } = this;
    this.saver = new ValueSaver(ctx, books, cursor);
    const { saver } = this;
    this.issues = new IssueNavigator(ctx, cursor, books, saver, selector, panel);
    const progress = new ReviewProgress(ctx, books, renderer, saver, selector, panel);
    this.bindings = [
      new TranscriptEditing(ctx, cursor, books, renderer, saver, selector, progress, panel),
      new Shortcuts(els, state, this.issues, scan),
      scan,
      this.divider,
      this.dialog,
    ];
  }

  // `onBack` is called when the reviewer asks to go back to the folders.
  bind(onBack: () => void): void {
    this.bindings.forEach((part) => part.bind());
    this.bindPanel();
    this.bindPageLifecycle();
    // The button must not take the focus from the value being edited: canLeave saves it.
    this.els.back.addEventListener('mousedown', (event) => event.preventDefault());
    this.els.back.addEventListener('click', onBack);
  }

  // A folder was opened: list its books and go to where the reviewer stopped last time,
  // or to the first book's first issue.
  async enter(folder: AppState): Promise<void> {
    const { els, state } = this;
    els.review.hidden = false;
    els.folder.textContent = folder.name;
    els.folder.title = folder.folder ?? '';
    state.spec = folder.spec;
    this.divider.setSplit(folder.split);
    await this.books.loadList();
    this.position.reset();
    const place = folder.position;
    const remembered = (book: BookEntry): boolean => !book.error && book.name === place?.book;
    const last = place ? state.books.findIndex(remembered) : -1;
    if (place && last !== -1 && await this.books.open(last, place.record)) {
      els.recordCard(state.recordIndex)?.scrollIntoView();
      return;
    }
    const first = state.books.findIndex((book) => !book.error);
    if (first === -1) {
      this.renderer.showEmpty(this.i18n.t('noBooks'));
      this.scan.show();
      this.panel.update();
      return;
    }
    await this.issues.openAtFirstIssue(first);
  }

  leave(): void {
    this.position.reset();
    this.state.reset();
    this.cursor.slot = null;
    this.renderer.clear();
    this.banner.hide();
    this.scan.show();
    this.els.review.hidden = true;
  }

  // Before going back to the folders or closing the window: save the value being edited.
  // False means stay: the save was refused and the person chose to go back to the edit.
  async canLeave(): Promise<boolean> {
    const { state } = this;
    if (state.leaving) return false;
    const field = state.document ? ValueField.focused() : null;
    state.leaving = true;
    try {
      const result = field ? await this.saver.save(field, true) : { ok: true };
      await this.saver.saved();
      await this.position.send();
      if (result.ok || !field) return true;
      if (await this.dialog.ask(result.reason ?? '')) {
        field.revert();
        this.books.issuesChanged();
        return true;
      }
      field.focus();
      return false;
    } finally {
      state.leaving = false;
    }
  }

  private bindPanel(): void {
    const { els, issues } = this;
    // Panel buttons must not take the focus (and the selection) away from the transcript.
    els.panel.addEventListener('mousedown', (event) => {
      if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
    });
    const on = (button: HTMLButtonElement, action: () => Promise<void>): void => {
      button.addEventListener('click', () => {
        action().catch(() => {});
      });
    };
    on(els.nextIssue, () => issues.gotoIssue(Direction.Forward));
    on(els.prevIssue, () => issues.gotoIssue(Direction.Back));
    on(els.nextBook, () => issues.gotoBook(Direction.Forward));
    on(els.prevBook, () => issues.gotoBook(Direction.Back));
    on(els.dismiss, () => issues.dismiss());
    on(els.markUncertain, () => issues.mark(MarkKind.Uncertain));
    on(els.markGuess, () => issues.mark(MarkKind.Guess));
    on(els.markUnreadable, () => issues.mark(MarkKind.Unreadable));
    els.books.addEventListener('change', () => {
      this.saver.flush()
        .then(() => issues.openAtFirstIssue(Number(els.books.value)))
        .catch(() => {});
    });
  }

  // The value being edited is saved when the page is hidden or goes away.
  private bindPageLifecycle(): void {
    window.addEventListener('pagehide', () => this.saver.saveOnLeaving());
    document.addEventListener('visibilitychange', () => {
      const field = ValueField.focused();
      if (document.hidden && !this.state.leaving && field) this.saver.save(field).catch(() => {});
    });
  }
}
