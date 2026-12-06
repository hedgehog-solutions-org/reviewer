import { PartStatus } from '@domain/book';
import Enums from '@domain/enums';
import type { Translator } from '@i18n/translator';

const statusWord = (value: unknown, i18n: Translator): string => {
  const known = Enums.parse(PartStatus, value);

  if (known) {
    return i18n.t(known);
  }

  return typeof value === 'string' ? value : '—';
};

export default statusWord;
