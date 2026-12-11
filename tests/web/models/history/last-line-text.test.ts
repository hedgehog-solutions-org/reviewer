import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import LastLineText from '@models/history/last-line-text';
import { t } from '../../support/words';
import { tu } from '../../support/ukrainian-words';

const dates = (iso: string): string => `<${iso.slice(0, 10)}>`;
const at = '2026-11-27T10:00:00.000Z';

const ACTIONS: readonly (readonly [string, string])[] = [
  ['created', 'lineWordCreated'],
  ['changed', 'lineWordChanged'],
  ['approved', 'lineWordApproved'],
  ['accepted', 'lineWordAccepted'],
  ['rejected', 'lineWordRejected'],
  ['removed', 'lineWordRemoved'],
];

describe('LastLineText', () => {
  it('a line is said as day, action and name', () => {
    expect(LastLineText.of({ at, by: 'Ivan P.', action: 'changed' }, new Translator(), dates))
      .toEqual({ when: '<2026-11-27>', what: t('lineWordChanged'), who: 'Ivan P.' });
  });

  it('each action the page knows is a bare word in the page\'s language', () => {
    const words = (translator: Translator): string[] => ACTIONS
      .map(([action]) => LastLineText.of({ at, by: 'x', action }, translator, dates).what);

    expect(words(new Translator())).toEqual(ACTIONS.map(([, key]) => t(key)));
    expect(words(new Translator(Language.Ukrainian))).toEqual(ACTIONS.map(([, key]) => tu(key)));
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
    expect(LastLineText.text({ when: 'WHEN', what: 'WHAT', who: 'WHO' })).toBe('WHEN · WHAT · WHO');
  });
});
