import { screen } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  afterEach, describe, expect, it,
} from 'vitest';
import { useApp } from '@contexts/app';
import { useTranslator } from '@i18n/provider';
import { atHome, reviewing } from './app-state';
import fakeHttp, { ok } from './fake-http';
import renderApp from './render-app';

const Folder = () => {
  const { state } = useApp();
  const t = useTranslator();
  const [shown, setShown] = useState(false);

  return (
    <div>
      <p>{`${t.t('theme')}: ${state.name ?? '-'}`}</p>
      <button type="button" onClick={() => setShown(true)}>show</button>
      {shown && <p>shown</p>}
    </div>
  );
};

describe('renderApp', () => {
  afterEach(() => {
    document.documentElement.lang = '';
  });

  it('a component sees the state given, in the language given', () => {
    renderApp(<Folder />, { state: reviewing(), language: 'uk' });
    expect(screen.getByText('Тема: 1946')).toBeInTheDocument();
  });

  it('with no state given, the state is asked of the server as the app starts', async () => {
    renderApp(<Folder />, { http: fakeHttp({ 'GET /api/state': ok(atHome({ name: 'x' })) }) });
    expect(await screen.findByText('Theme: x')).toBeInTheDocument();
  });

  it('gives a user that acts on the page', async () => {
    const { user } = renderApp(<Folder />, { state: atHome() });
    await user.click(screen.getByRole('button', { name: 'show' }));
    expect(screen.getByText('shown')).toBeInTheDocument();
  });
});
