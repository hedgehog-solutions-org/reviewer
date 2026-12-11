import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import Messages from '@models/messages';
import { t } from '../support/words';
import { tu, ukrainianServerWords } from '../support/ukrainian-words';

const SERVER_WORDS = 'something odd';
const FOLDER_GONE = 'That folder no longer exists.';

const en = new Messages(new Translator());
const uk = new Messages(new Translator(Language.Ukrainian));

describe('Messages', () => {
  it('a refusal says the server\'s own words when it has no translation', () => {
    expect(en.refusal({ error: SERVER_WORDS }, 400)).toBe(SERVER_WORDS);
  });

  it('a refusal the page knows is said in the page\'s language', () => {
    expect(uk.refusal({ error: FOLDER_GONE }, 404)).toBe(ukrainianServerWords(FOLDER_GONE));
    expect(en.refusal({ error: FOLDER_GONE }, 404)).toBe(FOLDER_GONE);
  });

  it('a document of a newer spec names both versions', () => {
    const newer = t('newerSpec', { spec: '2.0', supported: 1 });
    expect(en.refusal({ spec: '2.0', supported: 1, error: SERVER_WORDS }, 422)).toBe(newer);
    expect(en.refusal({ spec: '2.0', supported: 1 }, 422)).toBe(newer);
  });

  it('a newer spec without its own version still names the supported one', () => {
    expect(en.refusal({ supported: 1 }, 422)).toBe(t('newerSpec', { spec: '', supported: 1 }));
  });

  it('a refusal with no words is said by its status', () => {
    expect(en.refusal({}, 500)).toBe(t('errorStatus', { status: 500 }));
    expect(en.refusal(null, 502)).toBe(t('errorStatus', { status: 502 }));
    expect(uk.refusal(null, 502)).toBe(tu('errorStatus', { status: 502 }));
  });

  it('a save that was refused says why', () => {
    expect(en.notSaved({ error: SERVER_WORDS })).toBe(t('notSaved', { reason: SERVER_WORDS }));
    expect(uk.notSaved({ error: FOLDER_GONE })).toBe(tu('notSaved', { reason: ukrainianServerWords(FOLDER_GONE) }));
  });

  it('a save with no answer or no reason says that the app is not responding', () => {
    expect(en.notSaved(null)).toBe(t('notSaved', { reason: t('notRespondingShort') }));
    expect(en.notSaved({})).toBe(t('notSaved', { reason: t('notRespondingShort') }));
    expect(uk.notSaved(null)).toBe(tu('notSaved', { reason: tu('notRespondingShort') }));
  });

  it('a reason becomes a sentence: capital first, full stop at the end', () => {
    expect(Messages.asSentence('not allowed')).toBe('Not allowed.');
  });

  it('a reason that already ends a sentence gets no second stop', () => {
    expect(Messages.asSentence('Not allowed.')).toBe('Not allowed.');
    expect(Messages.asSentence('Really?')).toBe('Really?');
    expect(Messages.asSentence('Wait!')).toBe('Wait!');
    expect(Messages.asSentence('and so on…')).toBe('And so on…');
  });

  it('an empty reason stays a lone full stop', () => {
    expect(Messages.asSentence('')).toBe('.');
  });
});
