import { describe, expect, it } from 'vitest';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import openRefusal from '@contexts/app/open-refusal';
import { t } from '../../support/words';

const uk = new Translator(Language.Ukrainian);
const { server } = Translator.dictionaries[Language.Ukrainian];
const [KNOWN_REASON, KNOWN_REASON_IN_UKRAINIAN] = Object.entries(server)[0] ?? ['', ''];
const UNKNOWN_REASON = 'Brand new reason.';

describe('openRefusal()', () => {
  it('a folder refused with a reason says the reason, in the page\'s language', () => {
    expect(openRefusal(uk, { error: KNOWN_REASON }, 404)).toBe(KNOWN_REASON_IN_UKRAINIAN);
  });

  it('a reason the page has no translation for is said as the server wrote it', () => {
    expect(openRefusal(uk, { error: UNKNOWN_REASON }, 400)).toBe(UNKNOWN_REASON);
  });

  it('a folder refused with no reason says the status', () => {
    const english = new Translator();
    expect(openRefusal(english, null, 500)).toBe(t('openFailed', { status: 500 }));
    expect(openRefusal(english, {}, 422)).toBe(t('openFailed', { status: 422 }));
  });
});
