import { describe, expect, it } from 'vitest';

import type { BookSummary } from '@typings/repository';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import BookSummaryText, { SummarySize, SummaryTone } from '@models/search/book-summary-text';

const book = (more: Partial<BookSummary> = {}): BookSummary => ({
  id: 'b1',
  title: 'Метрична книга',
  place: 'Домоткань',
  archive: {
    name: 'ДАЧО', fonds: '12', inventory: '3', file: '45',
  },
  yearFrom: 1946,
  yearTo: 1948,
  revision: 1,
  records: 340,
  accepted: 212,
  descriptionReview: 'waiting',
  uploader: 'Ivan P.',
  updatedAt: '2026-11-27T12:00:00.000Z',
  ...more,
});

const en = new BookSummaryText(new Translator());
const uk = new BookSummaryText(new Translator(Language.Ukrainian));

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

  it('the archive reference is its name, then the fonds, inventory and file it has', () => {
    expect(en.reference(book())).toBe('ДАЧО, fonds 12, inventory 3, file 45');
    expect(uk.reference(book())).toBe('ДАЧО, ф. 12, оп. 3, спр. 45');
  });

  it('the archive reference leaves out what the book does not have', () => {
    expect(en.reference(book({ archive: { name: 'ДАЧО', inventory: '3' } }))).toBe('ДАЧО, inventory 3');
    expect(en.reference(book({ archive: { name: 'ДАЧО' } }))).toBe('ДАЧО');
  });

  it('a book with no archive name has no reference, whatever else it has', () => {
    expect(en.reference(book({ archive: undefined }))).toBe('');
    expect(en.reference(book({ archive: { name: '', fonds: '12' } }))).toBe('');
  });

  it('a book is accepted when every record and the description are', () => {
    expect(en.status(book({ accepted: 340, descriptionReview: 'accepted' })))
      .toEqual({ text: 'accepted', tone: SummaryTone.Accepted });

    expect(uk.status(book({ accepted: 340, descriptionReview: 'accepted' })).text).toBe('прийнято');
  });

  it('a book is not accepted while records are left, however its description stands', () => {
    expect(en.status(book({ accepted: 212, descriptionReview: 'accepted' })))
      .toEqual({ text: '212 / 340 accepted', tone: SummaryTone.Unreviewed });
  });

  it('a book is not accepted while its description is not, though every record is', () => {
    expect(en.status(book({ accepted: 340 })))
      .toEqual({ text: '340 / 340 accepted', tone: SummaryTone.Unreviewed });

    expect(uk.status(book({ accepted: 340, descriptionReview: 'rejected' })).text).toBe('340 / 340 прийнято');
  });

  it('a candidate is one line: place, years, review, records, uploader', () => {
    const { title, lines } = en.candidate(book());
    expect(title).toBe('Метрична книга');
    expect(lines).toHaveLength(1);
    expect(lines[0]?.size).toBe(SummarySize.Normal);
    expect(texts(lines[0])).toEqual(['Домоткань', '1946–1948', '212 / 340 accepted', '340 records', 'by Ivan P.']);
  });

  it('a candidate leaves out the pieces it has no text for', () => {
    const { lines } = en.candidate(book({
      place: undefined, yearFrom: undefined, yearTo: undefined, uploader: '',
    }));

    expect(texts(lines[0])).toEqual(['212 / 340 accepted', '340 records']);
  });

  it('a candidate counts its records in the page\'s plural form', () => {
    expect(texts(uk.candidate(book({ records: 2, accepted: 0 })).lines[0])).toContain('2 записи');
    expect(texts(uk.candidate(book({ records: 5, accepted: 0 })).lines[0])).toContain('5 записів');
    expect(texts(uk.candidate(book({ records: 21, accepted: 0 })).lines[0])).toContain('21 запис');
    expect(texts(en.candidate(book({ records: 1, accepted: 0 })).lines[0])).toContain('1 record');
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

  it('a result is two lines: where, when and which archive file, then, smaller, how far along', () => {
    const { title, lines } = en.result(book());
    expect(title).toBe('Метрична книга');
    expect(lines.map((line) => line.size)).toEqual([SummarySize.Normal, SummarySize.Small]);
    expect(texts(lines[0])).toEqual(['Домоткань', '1946–1948', 'ДАЧО, fonds 12, inventory 3, file 45']);
    expect(texts(lines[1])).toEqual(['340 records', '212 / 340 accepted', 'by Ivan P.', 'Nov 27, 2026']);
  });

  it('a result shows the day of the last change in the page\'s language', () => {
    const expected = new Intl.DateTimeFormat('uk', { dateStyle: 'medium' }).format(Date.parse('2026-11-27T12:00:00.000Z'));
    expect(texts(uk.result(book()).lines[1]).at(-1)).toBe(expected);
  });

  it('a result shows a time that cannot be read as it came', () => {
    expect(texts(en.result(book({ updatedAt: 'yesterday-ish' })).lines[1]).at(-1)).toBe('yesterday-ish');
  });

  it('a result leaves out what the book does not say', () => {
    const { lines } = en.result(book({ place: undefined, archive: undefined, uploader: '' }));
    expect(texts(lines[0])).toEqual(['1946–1948']);
    expect(texts(lines[1])).toEqual(['340 records', '212 / 340 accepted', 'Nov 27, 2026']);
  });
});
