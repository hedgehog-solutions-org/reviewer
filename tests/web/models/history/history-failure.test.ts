import { describe, expect, it } from 'vitest';
import { RefusalCode } from '@domain/sync';
import { Translator } from '@i18n/translator';
import historyFailure from '@models/history/history-failure';

const i18n = new Translator();

describe('what a history or a page of the log says when it is not read', () => {
  it('says Reviewer is not responding when no answer came', () => {
    expect(historyFailure(null, 'historyBookRemoved', i18n)).toBe('Reviewer is not responding.');
  });

  it('says the book was removed in the words it is given', () => {
    const answer = {
      status: 422, code: RefusalCode.BookRemoved, refusal: { code: 'book_removed', error: 'gone' },
    };

    expect(historyFailure(answer, 'logBookRemoved', i18n))
      .toBe('This book was removed from the repository: its history is no longer there.');
  });

  it('says any other refusal as a sentence', () => {
    const answer = { status: 422, code: undefined, refusal: { error: 'the repository is down' } };
    expect(historyFailure(answer, 'historyBookRemoved', i18n)).toBe('The repository is down.');
  });
});
