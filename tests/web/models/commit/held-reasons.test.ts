import { describe, expect, it } from 'vitest';

import { HeldCode } from '@domain/sync';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import HeldReasons from '@models/commit/held-reasons';
import { t } from '../../support/words';
import { tu } from '../../support/ukrainian-words';

const en = new HeldReasons(new Translator());
const uk = new HeldReasons(new Translator(Language.Ukrainian));

const REASONS: readonly (readonly [HeldCode, string])[] = [
  [HeldCode.Conflict, 'heldConflict'],
  [HeldCode.Awaiting, 'heldAwaiting'],
  [HeldCode.RemovedId, 'heldRemovedId'],
  [HeldCode.NoPart, 'heldNoPart'],
  [HeldCode.Behind, 'heldBehind'],
  [HeldCode.CannotMove, 'heldCannotMove'],
  [HeldCode.RejectedRecord, 'heldRejectedRecord'],
  [HeldCode.OtherAccount, 'heldOtherAccount'],
  [HeldCode.RejectedSuggestion, 'heldRejectedSuggestion'],
  [HeldCode.TooLarge, 'heldTooLarge'],
];

describe('HeldReasons', () => {
  it.each(REASONS)('the reason a change held as %s is said in English and Ukrainian', (code, key) => {
    expect(en.reason(code)).toBe(t(key));
    expect(uk.reason(code)).toBe(tu(key));
  });

  it('every held code has its own reason', () => {
    expect(REASONS.map(([code]) => code).sort()).toEqual(Object.values(HeldCode).sort());
  });

  it('a reason this version does not know is said plainly', () => {
    expect(en.reason('later')).toBe(t('heldUnknown'));
    expect(uk.reason('later')).toBe(tu('heldUnknown'));
    expect(en.reason('')).toBe(t('heldUnknown'));
  });

  it('a held change is "not sent" with its reason, in both languages', () => {
    expect(en.sentence(HeldCode.Behind)).toBe(t('changeHeld', { reason: t('heldBehind') }));
    expect(uk.sentence(HeldCode.Conflict)).toBe(tu('changeHeld', { reason: tu('heldConflict') }));
  });

  it('a change sent and not confirmed yet is not called "not sent"', () => {
    expect(en.sentence(HeldCode.Awaiting)).toBe(t('changeSent'));
    expect(uk.sentence(HeldCode.Awaiting)).toBe(tu('changeSent'));
  });

  it('a code this version does not know is said as not sent, plainly', () => {
    expect(en.sentence('later')).toBe(t('changeHeld', { reason: t('heldUnknown') }));
  });

  it('a rejected suggestion whose text is not known here does not ask to change it', () => {
    expect(en.sentence(HeldCode.RejectedSuggestion, true))
      .toBe(t('changeHeld', { reason: t('heldRejectedSuggestionUnknown') }));

    expect(uk.sentence(HeldCode.RejectedSuggestion, true))
      .toBe(tu('changeHeld', { reason: tu('heldRejectedSuggestionUnknown') }));

    expect(en.sentence(HeldCode.RejectedSuggestion, false))
      .toBe(t('changeHeld', { reason: t('heldRejectedSuggestion') }));
  });

  it('an unknown text matters only to a rejected suggestion', () => {
    expect(en.sentence(HeldCode.Behind, true)).toBe(t('changeHeld', { reason: t('heldBehind') }));
    expect(en.sentence(HeldCode.Awaiting, true)).toBe(t('changeSent'));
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
