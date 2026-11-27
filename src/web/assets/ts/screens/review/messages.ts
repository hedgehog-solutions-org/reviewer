// What the server's refusals mean, in the page's language.
import type { Answer } from '../../api/answer.js';
import type { Translator } from '../../i18n/translator.js';

export default class Messages {
  constructor(private readonly i18n: Translator) {}

  // Why the server refused: its own words, or, for a document of a spec version this app
  // does not read (both versions given), the same in the page's language.
  refusal(answer: Answer<unknown>): string {
    const { refusal } = answer;
    if (refusal?.supported !== undefined) {
      return this.i18n.t('newerSpec', { spec: refusal.spec ?? '', supported: refusal.supported });
    }
    return refusal?.error
      ? this.i18n.server(refusal.error)
      : this.i18n.t('errorStatus', { status: answer.status });
  }

  // "Not saved: …", with the server's reason, or that it does not answer.
  notSaved(answer: Answer<unknown> | null): string {
    const reason = answer?.refusal?.error;
    return this.i18n.t('notSaved', {
      reason: reason ? this.i18n.server(reason) : this.i18n.t('notRespondingShort'),
    });
  }

  static asSentence(reason: string): string {
    return `${reason.charAt(0).toUpperCase()}${reason.slice(1)}.`;
  }
}
