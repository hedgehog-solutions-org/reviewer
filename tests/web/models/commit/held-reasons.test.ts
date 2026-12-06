import { describe, expect, it } from 'vitest';

import { HeldCode } from '@domain/sync';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import HeldReasons from '@models/commit/held-reasons';

const en = new HeldReasons(new Translator());
const uk = new HeldReasons(new Translator(Language.Ukrainian));

const REASONS: readonly (readonly [HeldCode, string, string])[] = [
  [HeldCode.Conflict, 'in conflict; resolve it first', 'у конфлікті; спершу розв’яжіть його'],
  [HeldCode.Awaiting, 'sent, not confirmed yet: pull', 'надіслано, ще не підтверджено: отримайте зміни'],
  [
    HeldCode.RemovedId,
    'this id was removed from the book and cannot be used again',
    'цей ідентифікатор вилучено з книги, і його не можна використати знову',
  ],
  [HeldCode.NoPart, 'this part is not in the repository', 'цієї частини немає в репозиторії'],
  [
    HeldCode.Behind,
    'changed in the repository: pull, then check',
    'змінилося в репозиторії: отримайте зміни, тоді перевірте',
  ],
  [
    HeldCode.CannotMove,
    'only its author can move a record that is not reviewed; the order stays here',
    'переносити неперевірений запис може лише його автор; порядок лишається тут',
  ],
  [
    HeldCode.RejectedRecord,
    'a rejected record can be changed only by its author: undo this change',
    'відхилений запис може змінити лише його автор: скасуйте цю зміну',
  ],
  [
    HeldCode.OtherAccount,
    'made under another account on this computer: sign in as that account to send it',
    'зроблено в іншому обліковому записі на цьому комп’ютері: увійдіть у нього, щоб надіслати',
  ],
  [
    HeldCode.RejectedSuggestion,
    'this suggestion was rejected: change it, or send it again',
    'цю пропозицію відхилено: змініть її або надішліть знову',
  ],
  [
    HeldCode.TooLarge,
    'too large to send in one push: make it shorter',
    'завелика, щоб надіслати за один раз: скоротіть її',
  ],
];

describe('HeldReasons', () => {
  it.each(REASONS)('the reason a change held as %s is said in English and Ukrainian', (code, english, ukrainian) => {
    expect(en.reason(code)).toBe(english);
    expect(uk.reason(code)).toBe(ukrainian);
  });

  it('every held code has its own reason', () => {
    expect(REASONS.map(([code]) => code).sort()).toEqual(Object.values(HeldCode).sort());
  });

  it('a reason this version does not know is said plainly', () => {
    expect(en.reason('later')).toBe('it cannot be sent as it is');
    expect(uk.reason('later')).toBe('його не можна надіслати в такому вигляді');
    expect(en.reason('')).toBe('it cannot be sent as it is');
  });

  it('a held change is "not sent" with its reason, in both languages', () => {
    expect(en.sentence(HeldCode.Behind)).toBe('Not sent: changed in the repository: pull, then check');
    expect(uk.sentence(HeldCode.Conflict)).toBe('Не надсилається: у конфлікті; спершу розв’яжіть його');
  });

  it('a change sent and not confirmed yet is not called "not sent"', () => {
    expect(en.sentence(HeldCode.Awaiting)).toBe('Sent, not confirmed yet: pull');
    expect(uk.sentence(HeldCode.Awaiting)).toBe('Надіслано, ще не підтверджено: отримайте зміни');
  });

  it('a code this version does not know is said as not sent, plainly', () => {
    expect(en.sentence('later')).toBe('Not sent: it cannot be sent as it is');
  });

  it('a rejected suggestion whose text is not known here does not ask to change it', () => {
    expect(en.sentence(HeldCode.RejectedSuggestion, true))
      .toBe('Not sent: this suggestion was rejected: send it again, or undo it');

    expect(uk.sentence(HeldCode.RejectedSuggestion, true))
      .toBe('Не надсилається: цю пропозицію відхилено: надішліть її знову або скасуйте зміну');

    expect(en.sentence(HeldCode.RejectedSuggestion, false))
      .toBe('Not sent: this suggestion was rejected: change it, or send it again');
  });

  it('an unknown text matters only to a rejected suggestion', () => {
    expect(en.sentence(HeldCode.Behind, true)).toBe('Not sent: changed in the repository: pull, then check');
    expect(en.sentence(HeldCode.Awaiting, true)).toBe('Sent, not confirmed yet: pull');
  });

  it('a removed id and a missing part carry their reason as their note too', () => {
    expect(HeldReasons.notes(HeldCode.RemovedId)).toBe(true);
    expect(HeldReasons.notes(HeldCode.NoPart)).toBe(true);
  });

  it('no other reason, none given and an unknown one, repeats the note', () => {
    expect(HeldReasons.notes(HeldCode.Behind)).toBe(false);
    expect(HeldReasons.notes(HeldCode.Conflict)).toBe(false);
    expect(HeldReasons.notes(undefined)).toBe(false);
    expect(HeldReasons.notes('later')).toBe(false);
  });
});
