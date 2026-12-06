import type { Refusal } from '@typings/app';
import type { Translator } from '@i18n/translator';

export interface Rejection {
  readonly status: number;
  readonly refusal: Refusal | null;
}

class Messages {
  constructor(private readonly i18n: Translator) {}

  refusal(refusal: Refusal | null, status: number): string {
    if (refusal?.supported !== undefined) {
      return this.i18n.t('newerSpec', { spec: refusal.spec ?? '', supported: refusal.supported });
    }

    return refusal?.error
      ? this.i18n.server(refusal.error)
      : this.i18n.t('errorStatus', { status });
  }

  notSaved(refusal: Refusal | null): string {
    const reason = refusal?.error;

    return this.i18n.t('notSaved', {
      reason: reason ? this.i18n.server(reason) : this.i18n.t('notRespondingShort'),
    });
  }

  static asSentence(reason: string): string {
    const stop = /[.!?…]$/.test(reason) ? '' : '.';

    return `${reason.charAt(0).toUpperCase()}${reason.slice(1)}${stop}`;
  }
}

export default Messages;
