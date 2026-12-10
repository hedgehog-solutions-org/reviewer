import { waitFor } from '@testing-library/preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import Theme from '@domain/app';
import { WindowMode } from '@platform/desktop-bridge';
import { Language } from '@i18n/dictionary';
import { useTranslator } from '@i18n/provider';
import { Translator } from '@i18n/translator';
import { Screen } from '@app';
import { appState, reviewingAppState } from '../support/app-state';
import deferred from '../support/deferred';
import fakeHttp, { type Route, ok } from '../support/fake-http';
import renderApp from '../support/render-app';
import { getElement, queryElement } from '../support/elements';

const Said = ({ text }: { text: string }) => <p className="probe__said">{useTranslator().t(text)}</p>;

const APP_NAME = 'Reviewer';
const OPENED = reviewingAppState();
const FOLDER = OPENED.folder ?? '';
const UKRAINIAN = Translator.dictionaries[Language.Ukrainian];

const start = (state: Route, more = {}) => fakeHttp({
  'GET /api/state': state,
  'POST /api/open': ok(OPENED),
  ...more,
});

describe('<Screen>', () => {
  afterEach(() => {
    document.title = '';
    document.documentElement.lang = '';
    delete document.documentElement.dataset.theme;
  });

  it('shows nothing until the first state arrives', async () => {
    const state = deferred<RawAnswer>();
    const { container } = renderApp(<Screen />, { http: start(() => state.promise) });
    expect(container).toBeEmptyDOMElement();
    state.resolve(ok(appState()));
    await waitFor(() => expect(getElement('.home')).toBeInTheDocument());
  });

  it('the app opens on the home page when no folder is open', async () => {
    renderApp(<Screen />, { http: start(ok(appState())) });
    await waitFor(() => expect(getElement('.home')).toBeInTheDocument());
    expect(queryElement('.review')).toBeNull();
  });

  it('the app opens on the review page when a folder is open', async () => {
    renderApp(<Screen />, { http: start(ok(OPENED)) });
    await waitFor(() => expect(getElement('.review')).toBeInTheDocument());
    expect(queryElement('.home')).toBeNull();
  });

  it('the window is titled by the folder while reviewing and by the app alone at home', async () => {
    const { host } = renderApp(<Screen />, { http: start(ok(appState())), desktop: {} });
    await waitFor(() => expect(document.title).toBe(APP_NAME));
    host.reviewerDropped?.(FOLDER);
    await waitFor(() => expect(document.title).toBe(`${OPENED.name ?? ''} — ${APP_NAME}`));
  });

  it('the window is small at home and large while reviewing', async () => {
    const setMode = vi.fn(async () => {});

    const { host } = renderApp(<Screen />, {
      http: start(ok(appState())), desktop: { set_mode: setMode },
    });

    await waitFor(() => expect(setMode).toHaveBeenLastCalledWith(WindowMode.Home));
    host.reviewerDropped?.(FOLDER);
    await waitFor(() => expect(setMode).toHaveBeenLastCalledWith(WindowMode.Review));
  });

  it('the interface is in the language of the settings', async () => {
    const ui = (
      <>
        <Screen />
        <Said text="theme" />
      </>
    );

    renderApp(ui, { http: start(ok(appState({ language: 'uk' }))) });
    await waitFor(() => expect(getElement('.probe__said').textContent).toBe(UKRAINIAN.theme));
    await waitFor(() => expect(document.documentElement.lang).toBe('uk'));
  });

  it('a bug while starting is reported, not swallowed', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bug = new RangeError('a bug');

    renderApp(<Screen />, {
      http: start(() => {
        throw bug;
      }),
    });

    await waitFor(() => expect(report).toHaveBeenCalledWith(bug));
  });

  it('the page is in the theme of the settings', async () => {
    renderApp(<Screen />, { http: start(ok(appState({ theme: Theme.Dark }))) });
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
  });

  it('the system theme is written on the page as system, for the styles to follow the OS', async () => {
    renderApp(<Screen />, { http: start(ok(appState({ theme: Theme.System }))) });
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('system'));
  });
});
