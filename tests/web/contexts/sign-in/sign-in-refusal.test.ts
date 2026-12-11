import { describe, expect, it } from 'vitest';
import translatorFor from '@i18n/translator-for';
import signInRefusal from '@contexts/sign-in/sign-in-refusal';
import answerOf from '../../support/answer-of';
import { t } from '../../support/words';

const en = translatorFor('en');
const REPOSITORY_WORDS = 'no such address';
const REPOSITORY_SENTENCE = 'No such address.';
const STATUS = 500;
const STATUS_SAID = `${t('errorStatus', { status: String(STATUS) }).replace(/^./, (c) => c.toUpperCase())}.`;
const refused = (payload: object, status = 422) => answerOf(status, payload);

describe('signInRefusal', () => {
  it('a wrong code is told as a sentence of its own', () => {
    expect(signInRefusal(refused({ error: 'x', code: 'wrong_code' }), en))
      .toBe(t('signInWrongCode'));
  });

  it('too many requests are told as a sentence of their own', () => {
    expect(signInRefusal(refused({ error: 'x', code: 'too_many_requests' }), en))
      .toBe(t('signInTooMany'));
  });

  it('any other refusal is the repository words made a sentence', () => {
    expect(signInRefusal(refused({ error: REPOSITORY_WORDS }), en))
      .toBe(REPOSITORY_SENTENCE);
  });

  it('a refusal without words names the status', () => {
    expect(signInRefusal(answerOf(STATUS, {}), en)).toBe(STATUS_SAID);
  });
});
