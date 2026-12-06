import { describe, expect, it } from 'vitest';
import translatorFor from '@i18n/translator-for';
import signInRefusal from '@contexts/sign-in/sign-in-refusal';
import answerOf from '../../support/answer-of';

const en = translatorFor('en');
const refused = (payload: object, status = 422) => answerOf(status, payload);

describe('signInRefusal', () => {
  it('a wrong code is told as a sentence of its own', () => {
    expect(signInRefusal(refused({ error: 'x', code: 'wrong_code' }), en))
      .toBe('That code is not right, or no longer valid: check it, or send a new code.');
  });

  it('too many requests are told as a sentence of their own', () => {
    expect(signInRefusal(refused({ error: 'x', code: 'too_many_requests' }), en))
      .toBe('Too many codes were asked for: wait a while and try again.');
  });

  it('any other refusal is the repository words made a sentence', () => {
    expect(signInRefusal(refused({ error: 'no such address' }), en)).toBe('No such address.');
  });

  it('a refusal without words names the status', () => {
    expect(signInRefusal(answerOf(500, {}), en)).toBe('Error 500.');
  });
});
