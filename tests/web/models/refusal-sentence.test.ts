import { describe, expect, it } from 'vitest';
import translatorFor from '@i18n/translator-for';
import Messages from '@models/messages';
import refusalSentence from '@models/refusal-sentence';
import { t } from '../support/words';

const en = translatorFor('en');

describe('refusalSentence()', () => {
  it('makes the repository\'s words a sentence', () => {
    expect(refusalSentence({ status: 422, refusal: { error: 'no such address' } }, en))
      .toBe('No such address.');
  });

  it('names the status when the refusal has no words', () => {
    expect(refusalSentence({ status: 500, refusal: null }, en))
      .toBe(Messages.asSentence(t('errorStatus', { status: 500 })));
  });

  it('keeps the stop the words already end with', () => {
    expect(refusalSentence({ status: 422, refusal: { error: 'gone!' } }, en)).toBe('Gone!');
  });
});
