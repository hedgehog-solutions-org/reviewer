import { RecordType } from '@domain/book';
import Enums from '@domain/enums';
import SearchAsk, { Match } from '@domain/search';
import type { LocalHit, RecordHit } from '@typings/repository';
import { Review } from '@domain/sync';
import type { Translator } from '@i18n/translator';
import LastLineText from '../history/last-line-text';
import SearchFit from './search-fit';
import SearchFold from './search-fold';
import type {
  HitValue, HitLines, HitGroup, BookHeading,
} from '../types/record-hit-text';

interface Written {
  readonly record: RecordHit['record'];
  readonly values: RecordHit['values'];
}

class RecordHitText {
  private static readonly SHOWN = 3;

  static readonly TYPE_WORDS: Readonly<Record<RecordType, string>> = {
    [RecordType.Birth]: 'recordTypeBirth',
    [RecordType.Marriage]: 'recordTypeMarriage',
    [RecordType.Death]: 'recordTypeDeath',
    [RecordType.Other]: 'recordTypeOther',
  };

  constructor(
    private readonly i18n: Translator,
    private readonly dates: (iso: string) => string,
  ) {}

  // WHY: a book of this computer has no review: its hit is shown as reviewed, with no last line.
  localLines(
    hit: LocalHit,
    key: string,
    asked: readonly string[],
    match = Match.Exact,
  ): HitLines {
    return { ...this.shownLines(hit, asked, match), key };
  }

  lines(hit: RecordHit, asked: readonly string[], match = Match.Exact): HitLines {
    const { written } = hit;

    return {
      ...this.shownLines(hit, asked, match),
      key: RecordHitText.key(hit),
      notReviewed: Enums.parse(Review, hit.review) === Review.Waiting,
      last: written ? LastLineText.text(LastLineText.of(written, this.i18n, this.dates)) : '',
    };
  }

  // WHY: a hit is close when a word asked for fits a word of it, but none of its words exactly.
  static close(values: Written['values'], asked: readonly string[]): boolean {
    const own = values.flatMap((value) => SearchFold.fold(value.value).split(' ')).filter(Boolean);

    return asked.some((word) => !own.some((one) => SearchFit.exact(word, one)));
  }

  private shownLines(hit: Written, asked: readonly string[], match: Match): HitLines {
    const { i18n } = this;
    const { record } = hit;
    const headline: string[] = [];

    if (record.no) {
      headline.push(`№ ${record.no}`);
    }

    if (record.date) {
      headline.push(record.date);
    } else if (record.year !== undefined) {
      headline.push(String(record.year));
    }

    const type = SearchAsk.recordType(record.type);

    const values = hit.values.map((value) => ({
      key: value.key,
      label: this.label(value.label),
      value: value.value,
      matched: SearchFold.fit(SearchFold.fold(value.value).split(' ').filter(Boolean), asked, match)
        .matched,
    }));

    return {
      key: '',
      headline: headline.join(' · '),
      type,
      typeWord: i18n.t(RecordHitText.TYPE_WORDS[type]),
      close: RecordHitText.close(hit.values, asked),
      values: RecordHitText.shown(values),
      notReviewed: false,
      last: '',
    };
  }

  private static shown(values: readonly HitValue[]): HitValue[] {
    const shown = values.filter((value) => value.matched);
    const first = values[0];

    if (first && !first.matched) {
      shown.push(first);
    }

    values.forEach((value) => {
      if (shown.length < RecordHitText.SHOWN && !shown.includes(value)) {
        shown.push(value);
      }
    });

    return shown;
  }

  static key(hit: RecordHit): string {
    return `${hit.book.id}/${hit.record.id}`;
  }

  static groups(hits: readonly RecordHit[]): HitGroup[] {
    const groups: { book: RecordHit['book']; hits: RecordHit[] }[] = [];

    hits.forEach((hit) => {
      const last = groups[groups.length - 1];

      if (last && last.book.id === hit.book.id) {
        last.hits.push(hit);
      } else {
        groups.push({ book: hit.book, hits: [hit] });
      }
    });

    return groups;
  }

  static heading(book: RecordHit['book']): BookHeading {
    return RecordHitText.headingOf(book, book.id);
  }

  static headingOf(book: LocalHit['book'], fallback: string): BookHeading {
    const span = [book.yearFrom, book.yearTo].filter((year) => year !== undefined);
    const years = (span[0] === span[1] ? span.slice(0, 1) : span).join('–');

    return { title: book.title || fallback, detail: [book.place, years].filter(Boolean).join(' · ') };
  }

  private label(label: string | Readonly<Record<string, string>>): string {
    if (typeof label === 'string') {
      return label;
    }

    return label[this.i18n.language] ?? label.en ?? Object.values(label)[0] ?? '';
  }
}

export default RecordHitText;
