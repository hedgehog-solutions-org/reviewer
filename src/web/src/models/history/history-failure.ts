import { RefusalCode } from '@domain/sync';
import type { Translator } from '@i18n/translator';
import type { Rejection } from '../messages';
import refusalSentence from '../refusal-sentence';

export interface HistoryRejection extends Rejection {
  readonly code: RefusalCode | undefined;
}

const historyFailure = (
  answer: HistoryRejection | null,
  removed: string,
  i18n: Translator,
): string => {
  if (!answer) {
    return `${i18n.t('notRespondingShort')}.`;
  }

  if (answer.code === RefusalCode.BookRemoved) {
    return i18n.t(removed);
  }

  return refusalSentence(answer, i18n);
};

export default historyFailure;
