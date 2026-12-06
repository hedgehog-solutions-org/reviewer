import type { Translator } from '@i18n/translator';
import Messages, { type Rejection } from './messages';

const refusalSentence = (rejection: Rejection, i18n: Translator): string => (
  Messages.asSentence(new Messages(i18n).refusal(rejection.refusal, rejection.status))
);

export default refusalSentence;
