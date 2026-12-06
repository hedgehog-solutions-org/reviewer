import BookDocument from '@domain/book';
import Enums from '@domain/enums';
import type { RecordHit } from '@domain/repository';
import { Review } from '@domain/sync';
import type { Translator } from '@i18n/translator';
import AccountText from './account-text';
import LastLineText from '../history/last-line-text';
import SearchFold from './search-fold';

export interface HitValue {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly matched: boolean;
}

export interface HitLines {
  readonly key: string;
  readonly headline: string;
  readonly values: readonly HitValue[];
  readonly notReviewed: boolean;
  readonly last: string;
  readonly email: string | null;
  readonly shortEmail: string | null;
}

export interface HitGroup {
  readonly book: RecordHit['book'];
  readonly hits: readonly RecordHit[];
}

export interface BookHeading {
  readonly title: string;
  readonly detail: string;
}

export default class RecordHitText {
  private static readonly SHOWN = 3;

  constructor(
    private readonly i18n: Translator,
    private readonly dates: (iso: string) => string,
  ) {}

  lines(hit: RecordHit, asked: readonly string[]): HitLines {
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

    const type = BookDocument.headType(record);

    if (type) {
      headline.push(i18n.type(type));
    }

    const values = hit.values.map((value) => ({
      key: value.key,
      label: this.label(value.label),
      value: value.value,
      matched: SearchFold.fold(value.value).split(' ')
        .some((word) => word !== '' && asked.some((one) => word.startsWith(one))),
    }));

    const { written } = hit;
    const email = written?.email || null;

    return {
      key: RecordHitText.key(hit),
      headline: headline.join(' · '),
      values: RecordHitText.shown(values),
      notReviewed: Enums.parse(Review, hit.review) === Review.Waiting,
      last: written ? LastLineText.text(LastLineText.of(written, i18n, this.dates)) : '',
      email,
      shortEmail: email === null ? null : AccountText.short(email),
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
    const years = book.yearFrom === book.yearTo ? String(book.yearFrom) : `${book.yearFrom}–${book.yearTo}`;

    return { title: book.title || book.id, detail: [book.place, years].filter(Boolean).join(' · ') };
  }

  private label(label: string | Readonly<Record<string, string>>): string {
    if (typeof label === 'string') {
      return label;
    }

    return label[this.i18n.language] ?? label.en ?? Object.values(label)[0] ?? '';
  }
}
