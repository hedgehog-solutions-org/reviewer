import { describe, expect, it } from 'vitest';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import openRefusal from '@contexts/app/open-refusal';

const uk = new Translator(Language.Ukrainian);

describe('openRefusal', () => {
  it('a folder refused with a reason says the reason, in the page\'s language', () => {
    const refusal = { error: 'That folder no longer exists.' };
    expect(openRefusal(uk, refusal, 404)).toBe('Цієї теки вже немає.');
  });

  it('a reason the page has no translation for is said as the server wrote it', () => {
    expect(openRefusal(uk, { error: 'Brand new reason.' }, 400)).toBe('Brand new reason.');
  });

  it('a folder refused with no reason says the status', () => {
    const english = new Translator();

    expect(openRefusal(english, null, 500))
      .toBe('The folder could not be opened (error 500).');

    expect(openRefusal(english, {}, 422))
      .toBe('The folder could not be opened (error 422).');
  });
});
