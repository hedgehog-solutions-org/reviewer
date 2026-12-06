import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import LastLineText from '@models/history/last-line-text';

const dates = (iso: string): string => `<${iso.slice(0, 10)}>`;
const at = '2026-11-27T10:00:00.000Z';

describe('LastLineText', () => {
  it('a line is said as day, action and name', () => {
    expect(LastLineText.of({ at, by: 'Ivan P.', action: 'changed' }, new Translator(), dates))
      .toEqual({ when: '<2026-11-27>', what: 'changed', who: 'Ivan P.' });
  });

  it('each action the page knows is a bare word in the page\'s language', () => {
    const words = (translator: Translator): string[] => ['created', 'changed', 'approved', 'accepted', 'rejected', 'removed']
      .map((action) => LastLineText.of({ at, by: 'x', action }, translator, dates).what);

    expect(words(new Translator())).toEqual(['created', 'changed', 'approved', 'accepted', 'rejected', 'removed']);

    expect(words(new Translator(Language.Ukrainian)))
      .toEqual(['створено', 'змінено', 'схвалено', 'прийнято', 'відхилено', 'вилучено']);
  });

  it('an action this version does not know is shown as it came', () => {
    expect(LastLineText.of({ at, by: 'x', action: 'frobnicated' }, new Translator(), dates).what).toBe('frobnicated');
  });

  it('an action known as history but with no word of its own is shown as it came', () => {
    expect(LastLineText.of({ at, by: 'x', action: 'withdrawn' }, new Translator(), dates).what).toBe('withdrawn');
  });

  it('the address is not in the line', () => {
    const parts = LastLineText.of({
      at, by: 'Ivan', action: 'changed', email: 'ivan@example.org',
    }, new Translator(), dates);

    expect(LastLineText.text(parts)).not.toContain('ivan@example.org');
  });

  it('the parts are joined in the order they are said, with a dot between', () => {
    expect(LastLineText.text({ when: 'Nov 27, 2026', what: 'changed', who: 'Ivan P.' }))
      .toBe('Nov 27, 2026 · changed · Ivan P.');
  });
});
