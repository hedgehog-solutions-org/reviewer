import { HeldCode } from '@domain/sync';
import Enums from '@domain/enums';
import type { Translator } from '@i18n/translator';

class HeldReasons {
  private static readonly KEYS: Readonly<Record<HeldCode, string>> = {
    [HeldCode.Conflict]: 'heldConflict',
    [HeldCode.Awaiting]: 'heldAwaiting',
    [HeldCode.RemovedId]: 'heldRemovedId',
    [HeldCode.NoPart]: 'heldNoPart',
    [HeldCode.Behind]: 'heldBehind',
    [HeldCode.CannotMove]: 'heldCannotMove',
    [HeldCode.RejectedRecord]: 'heldRejectedRecord',
    [HeldCode.OtherAccount]: 'heldOtherAccount',
    [HeldCode.RejectedSuggestion]: 'heldRejectedSuggestion',
    [HeldCode.TooLarge]: 'heldTooLarge',
  };

  private static readonly NOTED: readonly HeldCode[] = [HeldCode.RemovedId, HeldCode.NoPart];

  constructor(private readonly i18n: Translator) {}

  reason(code: string): string {
    const known = Enums.parse(HeldCode, code);

    return this.i18n.t(known ? HeldReasons.KEYS[known] : 'heldUnknown');
  }

  sentence(code: string, textUnknown = false): string {
    const known = Enums.parse(HeldCode, code);

    if (known === HeldCode.Awaiting) {
      return this.i18n.t('changeSent');
    }

    if (known === HeldCode.RejectedSuggestion && textUnknown) {
      return this.i18n.t('changeHeld', { reason: this.i18n.t('heldRejectedSuggestionUnknown') });
    }

    return this.i18n.t('changeHeld', { reason: this.reason(code) });
  }

  static notes(code: string | undefined): boolean {
    const known = Enums.parse(HeldCode, code);

    return known !== undefined && HeldReasons.NOTED.includes(known);
  }
}

export default HeldReasons;
