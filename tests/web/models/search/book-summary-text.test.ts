import { describe, expect, it } from 'vitest';

import type { BookSummary } from '@typings/repository';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import BookSummaryText, { SummarySize, SummaryTone } from '@models/search/book-summary-text';
import { t, tc } from '../../support/words';
import { tcu, tu } from '../../support/ukrainian-words';

const TITLE = 'Метрична книга';
const PLACE = 'Домоткань';
const ARCHIVE = 'ДАЧО';
const UPLOADER = 'Ivan P.';

const book = (more: Partial<BookSummary> = {}): BookSummary => ({
  id: 'b1',
  title: TITLE,
  place: PLACE,
  archive: {
    name: ARCHIVE, fonds: '12', inventory: '3', file: '45',
  },
  yearFrom: 1946,
  yearTo: 1948,
  revision: 1,
  records: 340,
  accepted: 212,
  descriptionReview: 'waiting',
  uploader: UPLOADER,
  updatedAt: '2026-11-27T12:00:00.000Z',
  ...more,
});

const en = new BookSummaryText(new Translator());
const uk = new BookSummaryText(new Translator(Language.Ukrainian));

const progress = (accepted: number, records: number): string => (
  t('progressAccepted', { accepted, records }));

const records = (count: number): string => `${count} ${tc(count, 'record')}`;

const ukrainianRecords = (count: number): string => `${count} ${tcu(count, 'record')}`;

const texts = (line: { pieces: readonly { text: string }[] } | undefined): string[] => (
  line?.pieces ?? []).map((piece) => piece.text);

describe('BookSummaryText', () => {
  it('years: a span when the book covers several, one year when it covers one', () => {
    expect(BookSummaryText.years(book())).toBe('1946–1948');
    expect(BookSummaryText.years(book({ yearTo: 1946 }))).toBe('1946');
  });

  it('years: the one year given, or nothing when none is given', () => {
    expect(BookSummaryText.years(book({ yearTo: undefined }))).toBe('1946');
    expect(BookSummaryText.years(book({ yearFrom: undefined, yearTo: undefined }))).toBe('');
  });

  it('the archive reference is the fonds, inventory and file it has, with "-" between, beside the archive', () => {
    expect(BookSummaryText.archiveReference(book())).toEqual({ name: ARCHIVE, reference: '12-3-45' });
  });

  it('the archive reference leaves out a key that is not there or only white space', () => {
    expect(BookSummaryText.archiveReference(book({ archive: { name: ARCHIVE, inventory: '3', file: ' ' } })))
      .toEqual({ name: ARCHIVE, reference: '3' });

    expect(BookSummaryText.archiveReference(book({ archive: { name: ARCHIVE } })))
      .toEqual({ name: ARCHIVE, reference: '' });
  });

  it('a reference that is not three numbers is shown as it is written', () => {
    const lublin = { name: 'AP Lublin', fonds: '88/689/0/-/19' };
    expect(BookSummaryText.archiveReference(book({ archive: lublin }))?.reference).toBe('88/689/0/-/19');
  });

  it('a book with no archive name has no archive reference, whatever else it has', () => {
    expect(BookSummaryText.archiveReference(book({ archive: undefined }))).toBeNull();
    expect(BookSummaryText.archiveReference(book({ archive: { name: ' ', fonds: '12' } }))).toBeNull();
  });

  it('the facts of a book are its place, its years and its archive file', () => {
    expect(BookSummaryText.facts(book())).toEqual({
      place: PLACE, years: '1946–1948', archive: { name: ARCHIVE, reference: '12-3-45' },
    });

    expect(BookSummaryText.facts(book({ place: undefined, archive: undefined })))
      .toEqual({ place: '', years: '1946–1948', archive: null });
  });

  it('a book is accepted when every record and the description are', () => {
    expect(en.status(book({ accepted: 340, descriptionReview: 'accepted' })))
      .toEqual({ text: t('bookAccepted'), tone: SummaryTone.Accepted });

    expect(uk.status(book({ accepted: 340, descriptionReview: 'accepted' })).text).toBe(tu('bookAccepted'));
  });

  it('a book is not accepted while records are left, however its description stands', () => {
    expect(en.status(book({ accepted: 212, descriptionReview: 'accepted' })))
      .toEqual({ text: progress(212, 340), tone: SummaryTone.Unreviewed });
  });

  it('a book is not accepted while its description is not, though every record is', () => {
    expect(en.status(book({ accepted: 340 })))
      .toEqual({ text: progress(340, 340), tone: SummaryTone.Unreviewed });

    expect(uk.status(book({ accepted: 340, descriptionReview: 'rejected' })).text).toBe(tu('progressAccepted', { accepted: 340, records: 340 }));
  });

  it('a candidate is one line: place, years, review, records, uploader', () => {
    const { title, lines } = en.candidate(book());
    expect(title).toBe(TITLE);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.size).toBe(SummarySize.Normal);

    expect(texts(lines[0])).toEqual([
      PLACE, '1946–1948', progress(212, 340), records(340), t('bookUploader', { name: UPLOADER }),
    ]);
  });

  it('a candidate leaves out the pieces it has no text for', () => {
    const { lines } = en.candidate(book({
      place: undefined, yearFrom: undefined, yearTo: undefined, uploader: '',
    }));

    expect(texts(lines[0])).toEqual([progress(212, 340), records(340)]);
  });

  it('a candidate counts its records in the page\'s plural form', () => {
    const line = (model: BookSummaryText, count: number) => (
      texts(model.candidate(book({ records: count, accepted: 0 })).lines[0]));

    expect(line(uk, 2)).toContain(ukrainianRecords(2));
    expect(line(uk, 5)).toContain(ukrainianRecords(5));
    expect(line(uk, 21)).toContain(ukrainianRecords(21));
    expect(line(en, 1)).toContain(records(1));
  });

  it('only a review piece is coloured: accepted in its own tone, not yet accepted in its own', () => {
    const tones = (summary: BookSummary): SummaryTone[] => (
      en.candidate(summary).lines[0]?.pieces.map((piece) => piece.tone) ?? []);

    expect(tones(book())).toEqual([
      SummaryTone.Plain, SummaryTone.Plain, SummaryTone.Unreviewed,
      SummaryTone.Plain, SummaryTone.Plain,
    ]);

    expect(tones(book({ accepted: 340, descriptionReview: 'accepted' }))[2]).toBe(SummaryTone.Accepted);
  });

  it('a result is its title and, smaller, how far along it is (where, when and which file are its facts)', () => {
    const { title, lines } = en.result(book());
    expect(title).toBe(TITLE);
    expect(lines.map((line) => line.size)).toEqual([SummarySize.Small]);

    expect(texts(lines[0])).toEqual([
      records(340), progress(212, 340), t('bookUploader', { name: UPLOADER }), 'Nov 27, 2026',
    ]);
  });

  it('a result shows the day of the last change in the page\'s language', () => {
    const expected = new Intl.DateTimeFormat('uk', { dateStyle: 'medium' }).format(Date.parse('2026-11-27T12:00:00.000Z'));
    expect(texts(uk.result(book()).lines[0]).at(-1)).toBe(expected);
  });

  it('a result shows a time that cannot be read as it came', () => {
    expect(texts(en.result(book({ updatedAt: 'yesterday-ish' })).lines[0]).at(-1)).toBe('yesterday-ish');
  });

  it('a book of this computer says how many records it has and where it lies', () => {
    const { title, lines } = en.local({
      folder: '/books', name: 'births/1946', title: TITLE, place: PLACE, description: '', records: 3, yearFrom: 1946,
    });

    expect(title).toBe(TITLE);
    expect(lines.map((line) => line.size)).toEqual([SummarySize.Small]);
    expect(texts(lines[0])).toEqual([records(3), '/books/births/1946']);
  });

  it('a recent folder that is itself the book is named once', () => {
    const own = {
      title: TITLE, place: '', description: '', records: 1,
    };

    expect(texts(en.local({ ...own, folder: '/books/1946', name: '1946' }).lines[0]).at(-1)).toBe('/books/1946');
    expect(texts(en.local({ ...own, folder: 'C:\\books\\1946', name: '1946' }).lines[0]).at(-1)).toBe('C:\\books\\1946');
  });

  it('a result leaves out what the book does not say', () => {
    const { lines } = en.result(book({ place: undefined, archive: undefined, uploader: '' }));
    expect(texts(lines[0])).toEqual([records(340), progress(212, 340), 'Nov 27, 2026']);
  });
});
