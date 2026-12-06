import type { RecordHit, RecordSearch } from '@typings/repository';
import { RefusalCode } from '@domain/sync';
import type { Translator } from '@i18n/translator';
import type { BrowseFailure, SearchAnswer, Timer } from '@typings/browse-model';
import LineDates from '../line-dates';
import Messages from '../messages';
import RecordHitText from './record-hit-text';
import type { HitLines } from '../types/record-hit-text';
import SearchFold from './search-fold';
import BrowseModel from './browse-model';

export type RecordSearcher = (
  repository: string,
  text: string,
  cursor: string | null,
) => Promise<SearchAnswer<RecordSearch>>;

export interface HitRow {
  readonly key: string;
  readonly hit: RecordHit;
  readonly lines: HitLines;
  readonly downloading: boolean;
  readonly error: string | null;
}

export interface HitRowGroup {
  readonly book: RecordHit['book'];
  readonly rows: readonly HitRow[];
}

class RecordSearchModel {
  static readonly CAP = 200;

  static readonly MAX_TEXT = 100;

  private static readonly UNREACHABLE = 'the repository cannot be reached';

  private readonly messages: Messages;

  private readonly text: RecordHitText;

  private repository: string | null = null;

  private typed = '';

  private query = '';

  private asked: string[] = [];

  private ticket = 0;

  private hits: RecordHit[] = [];

  private next: string | null = null;

  private answered = false;

  private pageLoading = false;

  private moreLoading = false;

  private failedCursor: string | null = null;

  private failed: BrowseFailure | null = null;

  private downloadingKey: string | null = null;

  private readonly errors = new Map<string, string>();

  constructor(
    private readonly search: RecordSearcher,
    private readonly timer: Timer,
    private readonly i18n: Translator,
    private readonly changed: () => void,
  ) {
    this.messages = new Messages(i18n);
    const dates = new LineDates(i18n);
    this.text = new RecordHitText(i18n, (iso) => dates.format(iso));
  }

  get groups(): HitRowGroup[] {
    return RecordHitText.groups(this.hits).map((group) => ({
      book: group.book,
      rows: group.hits.map((hit) => {
        const key = RecordHitText.key(hit);

        return {
          key,
          hit,
          lines: this.text.lines(hit, this.asked),
          downloading: key === this.downloadingKey,
          error: this.errors.get(key) ?? null,
        };
      }),
    }));
  }

  get words(): readonly string[] {
    return this.asked;
  }

  get loading(): boolean {
    return this.pageLoading;
  }

  get loadingMore(): boolean {
    return this.moreLoading;
  }

  get hasMore(): boolean {
    return this.next !== null;
  }

  get empty(): string | null {
    if (this.pageLoading || this.failed || this.hits.length > 0) {
      return null;
    }

    if (!this.query) {
      return this.i18n.t('recordsPrompt');
    }

    return this.answered ? this.i18n.t('browseNothing') : null;
  }

  get capped(): string | null {
    return this.hits.length >= RecordSearchModel.CAP && this.next === null
      ? this.i18n.t('recordsCapped', { count: RecordSearchModel.CAP })
      : null;
  }

  get failure(): BrowseFailure | null {
    return this.failed;
  }

  get downloading(): boolean {
    return this.downloadingKey !== null;
  }

  errorOf(key: string): string | null {
    return this.errors.get(key) ?? null;
  }

  open(repository: string, text = ''): void {
    this.repository = repository;
    this.typed = text;
    this.run(text);
  }

  choose(repository: string): void {
    this.repository = repository;
    this.run(this.typed);
  }

  type(text: string): void {
    this.typed = text;
    this.timer.clear();

    this.timer.set(BrowseModel.DELAY, () => {
      if (text.trim() !== this.query || this.failed) {
        this.run(text);
      }
    });
  }

  submit(text: string): void {
    this.typed = text;
    this.run(text);
  }

  more(): void {
    const { next } = this;

    if (this.pageLoading || this.moreLoading || next === null) {
      return;
    }

    this.moreLoading = true;
    this.failed = null;
    this.changed();
    this.read(next);
  }

  retry(): void {
    const cursor = this.failedCursor;

    if (!this.failed) {
      return;
    }

    if (cursor === null) {
      this.run(this.query);

      return;
    }

    this.moreLoading = true;
    this.failed = null;
    this.changed();
    this.read(cursor);
  }

  close(): void {
    this.timer.clear();
    this.ticket += 1;
    this.pageLoading = false;
    this.moreLoading = false;
  }

  beginDownload(key: string): boolean {
    if (this.downloadingKey !== null) {
      return false;
    }

    this.downloadingKey = key;
    this.errors.clear();
    this.changed();

    return true;
  }

  downloadDone(): void {
    this.downloadingKey = null;
    this.changed();
  }

  downloadFailed(key: string, message: string | null): void {
    this.downloadingKey = null;
    this.errors.set(key, message ?? this.i18n.t('notResponding'));
    this.changed();
  }

  private run(text: string): void {
    this.timer.clear();
    this.ticket += 1;
    this.query = text.trim();
    this.asked = SearchFold.words(this.query);
    this.hits = [];
    this.next = null;
    this.answered = false;
    this.errors.clear();
    this.failed = null;
    this.moreLoading = false;
    const refused = this.query ? this.refusedHere() : null;
    this.pageLoading = this.query !== '' && refused === null;

    if (refused) {
      this.failed = { text: Messages.asSentence(this.i18n.server(refused)), retry: false };
    }

    this.changed();

    if (this.pageLoading) {
      this.read(null);
    }
  }

  private refusedHere(): string | null {
    if ([...this.query].length > RecordSearchModel.MAX_TEXT) {
      return 'the search text is too long';
    }

    if (this.asked.length === 0) {
      return 'type a word of two letters or more';
    }

    if (this.asked.length > SearchFold.MAX_WORDS) {
      return 'type at most 8 words';
    }

    return null;
  }

  private read(cursor: string | null): void {
    const { repository, ticket } = this;

    if (repository === null) {
      return;
    }

    this.search(repository, this.query, cursor).then((answer) => {
      if (ticket === this.ticket) {
        this.take(answer, cursor);
      }
    }, () => {
      if (ticket === this.ticket) {
        this.fail(cursor, { text: this.i18n.t('notResponding'), retry: true });
      }
    });
  }

  private take(answer: SearchAnswer<RecordSearch>, cursor: string | null): void {
    if (!answer.ok) {
      this.fail(cursor, this.refusal(answer));

      return;
    }

    const { hits, next } = answer.data;
    const seen = new Set(this.hits.map((hit) => RecordHitText.key(hit)));

    const fresh = (Array.isArray(hits) ? hits : []).filter((hit) => {
      const key = RecordHitText.key(hit);

      if (seen.has(key)) {
        return false;
      }

      seen.add(key);

      return true;
    });

    this.hits = [...this.hits, ...fresh];
    this.next = typeof next === 'string' ? next : null;
    this.answered = true;
    this.pageLoading = false;
    this.moreLoading = false;
    this.changed();
  }

  private fail(cursor: string | null, failure: BrowseFailure): void {
    this.failedCursor = cursor;
    this.failed = failure;
    this.pageLoading = false;
    this.moreLoading = false;
    this.changed();
  }

  private refusal(answer: SearchAnswer<unknown>): BrowseFailure {
    const { i18n } = this;

    if (answer.code === RefusalCode.TooManyRequests) {
      const seconds = answer.refusal?.details?.retryAfter;
      const wait = typeof seconds === 'number' && seconds > 0 ? Math.ceil(seconds) : 60;

      return { text: i18n.t('recordsTooMany', { seconds: i18n.tn(wait, 'second') }), retry: true };
    }

    if (answer.code === RefusalCode.Unavailable) {
      return { text: Messages.asSentence(i18n.t('noticeClosed')), retry: true };
    }

    if (answer.refusal?.error === RecordSearchModel.UNREACHABLE) {
      return { text: i18n.t('browseUnreachable'), retry: true };
    }

    const reason = this.messages.refusal(answer.refusal, answer.status);

    return { text: Messages.asSentence(reason), retry: false };
  }
}

export default RecordSearchModel;
