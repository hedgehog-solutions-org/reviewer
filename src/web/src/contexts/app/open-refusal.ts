import type { Refusal } from '@typings/app';
import type { Translator } from '@i18n/translator';

const openRefusal = (
  i18n: Translator,
  refusal: Refusal | null,
  status: number,
): string => {
  const error = refusal?.error;

  return error ? i18n.server(error) : i18n.t('openFailed', { status });
};

export default openRefusal;
