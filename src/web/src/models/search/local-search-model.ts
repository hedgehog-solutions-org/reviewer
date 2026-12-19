import SearchAsk, { NO_FILTERS } from '@domain/search';
import type {
  LocalBook, LocalBookSearch, LocalHit, LocalRecordSearch,
} from '@typings/repository';
import type { SearchFilters } from '@typings/search-filters';
import type { Translator } from '@i18n/translator';
import type { BrowseFailure, SearchAnswer, Timer } from '@typings/browse-model';
import Messages from '../messages';
import type { BookHeading, HitLines } from '../types/record-hit-text';
import BookSummaryText, { type BookFacts, type SummaryLines } from './book-summary-text';
import BrowseModel from './browse-model';
import RecordHitText from './record-hit-text';
import RecordSearchModel from './record-search-model';
import SearchFold from './search-fold';

export type LocalBookSearcher = (
  text: string,
  filters: SearchFilters,
) => Promise<SearchAnswer<LocalBookSearch>>;

export type LocalRecordSearcher = (
  text: string,
  filters: SearchFilters,
) => Promise<SearchAnswer<LocalRecordSearch>>;

interface Whereabouts {
  readonly folder: string;
  readonly name: string;
}

export interface LocalBookRow {
  readonly key: string;
  readonly book: LocalBook;
  readonly summary: SummaryLines;
  readonly facts: BookFacts;
}

export interface LocalHitRow {
  readonly key: string;
  readonly hit: LocalHit;
  readonly lines: HitLines;
}

export interface LocalHitGroup {
  readonly key: string;
  readonly heading: BookHeading;
  readonly rows: readonly LocalHitRow[];
}

// WHY: the books of this computer that are of no repository, searched as a repository's are.
class LocalSearchModel {
  private readonly summaries: BookSummaryText;

  private readonly hitText: RecordHitText;

  private readonly messages: Messages;

  private typed = '';

  private wanted: SearchFilters = NO_FILTERS;

  private query = '';

  private filters: SearchFilters = NO_FILTERS;

  private asked: string[] = [];

  private ticket = 0;

  private found: readonly LocalBook[] = [];

  private hits: readonly LocalHit[] = [];

  private more = false;

  private answered = false;

  private waiting = false;

  private failed: BrowseFailure | null = null;

  constructor(
    private readonly searchBooks: LocalBookSearcher,
    private readonly searchRecords: LocalRecordSearcher,
    private readonly timer: Timer,
    private readonly i18n: Translator,
    private readonly changed: () => void,
  ) {
    this.summaries = new BookSummaryText(i18n);
    this.hitText = new RecordHitText(i18n, (iso) => iso);
    this.messages = new Messages(i18n);
  }

  static bookKey(book: Whereabouts): string {
    return `${book.folder}\n${book.name}`;
  }

  get books(): LocalBookRow[] {
    return this.found.map((book) => ({
      key: LocalSearchModel.bookKey(book),
      book,
      summary: this.summaries.local(book),
      facts: BookSummaryText.facts(book),
    }));
  }

  get groups(): LocalHitGroup[] {
    const groups: { key: string; heading: BookHeading; rows: LocalHitRow[] }[] = [];

    this.hits.forEach((hit) => {
      const book = LocalSearchModel.bookKey(hit);
      const key = `${book}/${hit.record.id}`;
      const lines = this.hitText.localLines(hit, key, this.asked, this.filters.match);
      const row = { key, hit, lines };
      const last = groups[groups.length - 1];

      if (last && last.key === book) {
        last.rows.push(row);
      } else {
        const heading = RecordHitText.headingOf(hit.book, hit.name);
        groups.push({ key: book, heading, rows: [row] });
      }
    });

    return groups;
  }

  get words(): readonly string[] {
    return this.asked;
  }

  get match(): SearchFilters['match'] {
    return this.filters.match;
  }

  // WHY: a type asked for with no name to find asks nothing of this computer, and is no failure.
  get unasked(): boolean {
    return this.filters.types.length > 0 && !this.namesAsked;
  }

  // WHY: a text no search for records can take finds books only, and that is no failure.
  private get namesAsked(): boolean {
    return this.asked.length > 0 && this.asked.length <= SearchFold.MAX_WORDS
      && [...this.query].length <= RecordSearchModel.MAX_TEXT;
  }

  // WHY: the text the shown results were asked for, which may lag what is being typed.
  get terms(): string {
    return this.query;
  }

  get loading(): boolean {
    return this.waiting;
  }

  get searched(): boolean {
    return this.answered;
  }

  get failure(): BrowseFailure | null {
    return this.failed;
  }

  get capped(): string | null {
    return this.more ? this.i18n.t('recordsCapped', { count: this.hits.length }) : null;
  }

  open(text = '', filters: SearchFilters = this.wanted): void {
    this.typed = text;
    this.wanted = filters;
    this.run();
  }

  type(text: string): void {
    this.typed = text;
    this.later();
  }

  filter(filters: SearchFilters): void {
    this.wanted = filters;
    this.run();
  }

  filterSoon(filters: SearchFilters): void {
    this.wanted = filters;
    this.later();
  }

  submit(text: string): void {
    this.typed = text;
    this.run();
  }

  retry(): void {
    if (this.failed) {
      this.run(this.query, this.filters);
    }
  }

  close(): void {
    this.timer.clear();
    this.ticket += 1;
    this.waiting = false;
  }

  private later(): void {
    this.timer.clear();

    this.timer.set(BrowseModel.DELAY, () => {
      const same = SearchAsk.same(this.wanted, this.filters);

      if (this.typed.trim() !== this.query || !same || this.failed) {
        this.run();
      }
    });
  }

  private run(text = this.typed, filters = this.wanted): void {
    this.timer.clear();
    this.ticket += 1;
    const { ticket } = this;
    this.query = text.trim();
    this.filters = filters;
    this.asked = SearchFold.words(this.query);
    this.found = [];
    this.hits = [];
    this.more = false;
    this.answered = false;
    this.failed = null;
    this.waiting = !this.unasked;
    this.changed();

    if (!this.waiting) {
      return;
    }

    const records = this.namesAsked
      ? this.searchRecords(this.query, filters) : Promise.resolve(null);

    // WHY: a book has no type: with one asked for, the books are not asked for.
    const typed = filters.types.length > 0;
    const books = typed ? Promise.resolve(null) : this.searchBooks(this.query, filters);

    Promise.all([books, records]).then(([found, hits]) => {
      if (ticket !== this.ticket) {
        return;
      }

      const refused = [found, hits].find((answer) => answer && !answer.ok);

      if (refused) {
        const reason = this.messages.refusal(refused.refusal, refused.status);
        this.fail({ text: Messages.asSentence(reason), retry: false });

        return;
      }

      this.found = found?.data.books ?? [];
      this.hits = hits?.data.hits ?? [];
      this.more = hits?.data.capped ?? false;
      this.answered = true;
      this.waiting = false;
      this.changed();
    }, () => {
      if (ticket === this.ticket) {
        this.fail({ text: this.i18n.t('notResponding'), retry: true });
      }
    });
  }

  private fail(failure: BrowseFailure): void {
    this.failed = failure;
    this.waiting = false;
    this.changed();
  }
}

export default LocalSearchModel;
