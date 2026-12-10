import { waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  afterEach, describe, expect, it,
} from 'vitest';
import { useApp } from '@contexts/app';
import { Language } from '@i18n/dictionary';
import { useTranslator } from '@i18n/provider';
import { Translator } from '@i18n/translator';
import { appState, reviewingAppState } from './app-state';
import { getElement, queryElement } from './elements';
import fakeHttp, { ok } from './fake-http';
import renderApp from './render-app';
import { t } from './words';

const NAME = 'x';
const UKRAINIAN = Translator.dictionaries[Language.Ukrainian];

const Folder = () => {
  const { state } = useApp();
  const i18n = useTranslator();
  const [shown, setShown] = useState(false);

  return (
    <div>
      <p className="probe__folder">{`${i18n.t('theme')}: ${state.name ?? '-'}`}</p>
      <button type="button" className="probe__show" onClick={() => setShown(true)}>show</button>
      {shown && <p className="probe__shown">shown</p>}
    </div>
  );
};

const folder = () => getElement('.probe__folder').textContent;

describe('renderApp()', () => {
  afterEach(() => {
    document.documentElement.lang = '';
  });

  it('a component sees the state given, in the language given', () => {
    const state = reviewingAppState();
    renderApp(<Folder />, { state, language: 'uk' });
    expect(folder()).toBe(`${String(UKRAINIAN.theme)}: ${state.name ?? ''}`);
  });

  it('with no state given, the state is asked of the server as the app starts', async () => {
    renderApp(<Folder />, { http: fakeHttp({ 'GET /api/state': ok(appState({ name: NAME })) }) });
    await waitFor(() => expect(folder()).toBe(`${t('theme')}: ${NAME}`));
  });

  it('gives a user that acts on the page', async () => {
    const { user } = renderApp(<Folder />, { state: appState() });
    await user.click(getElement('.probe__show'));
    expect(queryElement('.probe__shown')).not.toBeNull();
  });
});
