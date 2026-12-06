import type { Answer } from '@api/answer';
import { RefusalCode } from '@domain/sync';
import type { Translator } from '@i18n/translator';
import refusalSentence from '@models/refusal-sentence';

const signInRefusal = (answer: Answer<unknown>, i18n: Translator): string => {
  if (answer.code === RefusalCode.WrongCode) {
    return i18n.t('signInWrongCode');
  }

  if (answer.code === RefusalCode.TooManyRequests) {
    return i18n.t('signInTooMany');
  }

  return refusalSentence(answer, i18n);
};

export default signInRefusal;
