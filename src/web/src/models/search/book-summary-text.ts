import Enums from '@domain/enums';
import type { Archive, BookSummary, LocalBook } from '@typings/repository';
import { Review } from '@domain/sync';
import type { Translator } from '@i18n/translator';

// WHY: what a book of a repository and one of this computer both say of themselves.
interface Described {
  readonly place?: string | undefined;
  readonly yearFrom?: number | undefined;
  readonly yearTo?: number | undefined;
  readonly archive?: Archive | undefined;
}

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

// WHY: the protocol's archive reference: fonds, inventory and file, those there are, with "-".
export interface ArchiveReference {
  readonly name: string;
  readonly reference: string;
}

export interface BookFacts {
  readonly place: string;
  readonly years: string;
  readonly archive: ArchiveReference | null;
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

  // WHY: where, when and which archive file are drawn apart, each with its own sign (facts).
  result(book: BookSummary): SummaryLines {
    return {
      title: book.title,
      lines: [
        BookSummaryText.line(SummarySize.Small, [
          BookSummaryText.plain(this.i18n.tn(book.records, 'record')),
          this.status(book),
          BookSummaryText.plain(this.uploader(book)),
          BookSummaryText.plain(this.date(book.updatedAt)),
        ]),
      ],
    };
  }

  // WHY: a book of this computer has no review and no uploader; where it lies says which it is.
  local(book: LocalBook): SummaryLines {
    return {
      title: book.title,
      lines: [
        BookSummaryText.line(SummarySize.Small, [
          BookSummaryText.plain(this.i18n.tn(book.records, 'record')),
          BookSummaryText.plain(BookSummaryText.whereabouts(book)),
        ]),
      ],
    };
  }

  // WHY: a recent folder that is itself the book is named once, not twice.
  private static whereabouts(book: LocalBook): string {
    const last = book.folder.split(/[\\/]/).filter(Boolean).pop();

    return last === book.name ? book.folder : `${book.folder}/${book.name}`;
  }

  static facts(book: Described): BookFacts {
    return {
      place: book.place ?? '',
      years: BookSummaryText.years(book),
      archive: BookSummaryText.archiveReference(book),
    };
  }

  static archiveReference(book: Described): ArchiveReference | null {
    const { archive } = book;

    if (!archive?.name.trim()) {
      return null;
    }

    const keys = [archive.fonds, archive.inventory, archive.file];
    const reference = keys.map((key) => key?.trim() ?? '').filter(Boolean).join('-');

    return { name: archive.name, reference };
  }

  static years(book: Described): string {
    const years = [book.yearFrom, book.yearTo].filter((year) => year !== undefined);
    const span = years[0] === years[1] ? years.slice(0, 1) : years;

    return span.join('–');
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
