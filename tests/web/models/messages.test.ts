import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import Messages from '@models/messages';

const en = new Messages(new Translator());
const uk = new Messages(new Translator(Language.Ukrainian));

describe('Messages', () => {
  it('a refusal says the server\'s own words when it has no translation', () => {
    expect(en.refusal({ error: 'something odd' }, 400)).toBe('something odd');
  });

  it('a refusal the page knows is said in the page\'s language', () => {
    expect(uk.refusal({ error: 'That folder no longer exists.' }, 404)).toBe('Цієї теки вже немає.');
    expect(en.refusal({ error: 'That folder no longer exists.' }, 404)).toBe('That folder no longer exists.');
  });

  it('a document of a newer spec names both versions', () => {
    expect(en.refusal({ spec: '2.0', supported: 1, error: 'ignored' }, 422)).toContain('spec 2.0');
    expect(en.refusal({ spec: '2.0', supported: 1 }, 422)).toContain('spec 1.x');
  });

  it('a newer spec without its own version still names the supported one', () => {
    expect(en.refusal({ supported: 1 }, 422)).toBe(
      'the document follows spec ; this version of the app reads spec 1.x and earlier. Update the app.',
    );
  });

  it('a refusal with no words is said by its status', () => {
    expect(en.refusal({}, 500)).toBe('error 500');
    expect(en.refusal(null, 502)).toBe('error 502');
    expect(uk.refusal(null, 502)).toBe('помилка 502');
  });

  it('a save that was refused says why', () => {
    expect(en.notSaved({ error: 'something odd' })).toBe('Not saved: something odd');
    expect(uk.notSaved({ error: 'That folder no longer exists.' })).toBe('Не збережено: Цієї теки вже немає.');
  });

  it('a save with no answer or no reason says that the app is not responding', () => {
    expect(en.notSaved(null)).toBe('Not saved: Reviewer is not responding');
    expect(en.notSaved({})).toBe('Not saved: Reviewer is not responding');
    expect(uk.notSaved(null)).toBe('Не збережено: Reviewer не відповідає');
  });

  it('a reason becomes a sentence: capital first, full stop at the end', () => {
    expect(Messages.asSentence('not allowed')).toBe('Not allowed.');
  });

  it('a reason that already ends a sentence gets no second stop', () => {
    expect(Messages.asSentence('Not allowed.')).toBe('Not allowed.');
    expect(Messages.asSentence('Really?')).toBe('Really?');
    expect(Messages.asSentence('Wait!')).toBe('Wait!');
    expect(Messages.asSentence('and so on…')).toBe('And so on…');
  });

  it('an empty reason stays a lone full stop', () => {
    expect(Messages.asSentence('')).toBe('.');
  });
});
