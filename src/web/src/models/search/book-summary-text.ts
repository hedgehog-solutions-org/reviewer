import Enums from '@domain/enums';
import type { BookSummary } from '@typings/repository';
import { Review } from '@domain/sync';
import type { Translator } from '@i18n/translator';

export enum SummaryTone {
  Plain = 'plain',
  Unreviewed = 'unreviewed',
  Accepted = 'accepted',
}

export enum SummarySize {
  Normal = 'normal',
  Small = 'small',
}

export interface SummaryPiece {
  readonly text: string;
  readonly tone: SummaryTone;
}

export interface SummaryLine {
  readonly size: SummarySize;
  readonly pieces: readonly SummaryPiece[];
}

export interface SummaryLines {
  readonly title: string;
  readonly lines: readonly SummaryLine[];
}

class BookSummaryText {
  constructor(private readonly i18n: Translator) {}

  candidate(book: BookSummary): SummaryLines {
    return {
      title: book.title,
      lines: [BookSummaryText.line(SummarySize.Normal, [
        BookSummaryText.plain(book.place ?? ''),
        BookSummaryText.plain(BookSummaryText.years(book)),
        this.status(book),
        BookSummaryText.plain(this.i18n.tn(book.records, 'record')),
        BookSummaryText.plain(this.uploader(book)),
      ])],
    };
  }

  result(book: BookSummary): SummaryLines {
    return {
      title: book.title,
      lines: [
        BookSummaryText.line(SummarySize.Normal, [
          BookSummaryText.plain(book.place ?? ''),
          BookSummaryText.plain(BookSummaryText.years(book)),
          BookSummaryText.plain(this.reference(book)),
        ]),
        BookSummaryText.line(SummarySize.Small, [
          BookSummaryText.plain(this.i18n.tn(book.records, 'record')),
          this.status(book),
          BookSummaryText.plain(this.uploader(book)),
          BookSummaryText.plain(this.date(book.updatedAt)),
        ]),
      ],
    };
  }

  static years(book: BookSummary): string {
    const years = [book.yearFrom, book.yearTo].filter((year) => year !== undefined);
    const span = years[0] === years[1] ? years.slice(0, 1) : years;

    return span.join('–');
  }

  reference(book: BookSummary): string {
    const { archive } = book;

    if (!archive?.name) {
      return '';
    }

    const { i18n } = this;

    return [
      archive.name,
      archive.fonds ? i18n.t('archiveFonds', { value: archive.fonds }) : '',
      archive.inventory ? i18n.t('archiveInventory', { value: archive.inventory }) : '',
      archive.file ? i18n.t('archiveFile', { value: archive.file }) : '',
    ].filter(Boolean).join(', ');
  }

  status(book: BookSummary): SummaryPiece {
    const { i18n } = this;
    const description = Enums.parse(Review, book.descriptionReview) === Review.Accepted;

    if (description && book.accepted >= book.records) {
      return { text: i18n.t('bookAccepted'), tone: SummaryTone.Accepted };
    }

    const text = i18n.t('progressAccepted', { accepted: book.accepted, records: book.records });

    return { text, tone: SummaryTone.Unreviewed };
  }

  private uploader(book: BookSummary): string {
    return book.uploader ? this.i18n.t('bookUploader', { name: book.uploader }) : '';
  }

  private date(at: string): string {
    const time = Date.parse(at);

    if (Number.isNaN(time)) {
      return at;
    }

    return new Intl.DateTimeFormat(this.i18n.language, { dateStyle: 'medium' }).format(time);
  }

  private static plain(text: string): SummaryPiece {
    return { text, tone: SummaryTone.Plain };
  }

  private static line(size: SummarySize, pieces: readonly SummaryPiece[]): SummaryLine {
    return { size, pieces: pieces.filter((piece) => piece.text) };
  }
}

export default BookSummaryText;
