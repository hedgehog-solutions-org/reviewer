import { describe, expect, it } from 'vitest';
import { RefusalCode } from '@domain/sync';
import { Translator } from '@i18n/translator';
import historyFailure from '@models/history/history-failure';
import Messages from '@models/messages';
import { t } from '../../support/words';

const i18n = new Translator();
const REPOSITORY_DOWN = 'the repository is down';

describe('historyFailure()', () => {
  it('says Reviewer is not responding when no answer came', () => {
    expect(historyFailure(null, 'historyBookRemoved', i18n)).toBe(`${t('notRespondingShort')}.`);
  });

  it('says the book was removed in the words it is given', () => {
    const answer = {
      status: 422, code: RefusalCode.BookRemoved, refusal: { code: 'book_removed', error: 'gone' },
    };

    expect(historyFailure(answer, 'logBookRemoved', i18n))
      .toBe(t('logBookRemoved'));
  });

  it('says any other refusal as a sentence', () => {
    const answer = { status: 422, code: undefined, refusal: { error: REPOSITORY_DOWN } };
    expect(historyFailure(answer, 'historyBookRemoved', i18n)).toBe(Messages.asSentence(REPOSITORY_DOWN));
  });
});
