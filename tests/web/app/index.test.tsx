import { screen, waitFor } from '@testing-library/preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { Theme } from '@domain/app';
import { WindowMode } from '@platform/desktop-bridge';
import { useTranslator } from '@i18n/provider';
import { Screen } from '@app';
import { atHome, reviewing } from '../support/app-state';
import deferred from '../support/deferred';
import fakeHttp, { type Route, ok } from '../support/fake-http';
import renderApp from '../support/render-app';

const Said = ({ text }: { text: string }) => <p>{useTranslator().t(text)}</p>;

const start = (state: Route, more = {}) => fakeHttp({
  'GET /api/state': state,
  'POST /api/open': ok(reviewing()),
  ...more,
});

describe('the app', () => {
  afterEach(() => {
    document.title = '';
    document.documentElement.lang = '';
    delete document.documentElement.dataset.theme;
  });

  it('shows nothing until the first state arrives', async () => {
    const state = deferred<RawAnswer>();
    const { container } = renderApp(<Screen />, { http: start(() => state.promise) });
    expect(container).toBeEmptyDOMElement();
    state.resolve(ok(atHome()));
    await waitFor(() => expect(container.querySelector('.home')).toBeInTheDocument());
  });

  it('the app opens on the home page when no folder is open', async () => {
    const { container } = renderApp(<Screen />, { http: start(ok(atHome())) });
    await waitFor(() => expect(container.querySelector('.home')).toBeInTheDocument());
    expect(container.querySelector('.review')).not.toBeInTheDocument();
  });

  it('the app opens on the review page when a folder is open', async () => {
    const { container } = renderApp(<Screen />, { http: start(ok(reviewing())) });
    await waitFor(() => expect(container.querySelector('.review')).toBeInTheDocument());
    expect(container.querySelector('.home')).not.toBeInTheDocument();
  });

  it('the window is titled "<folder> — Reviewer" while reviewing and "Reviewer" at home', async () => {
    const { host } = renderApp(<Screen />, { http: start(ok(atHome())), desktop: {} });
    await waitFor(() => expect(document.title).toBe('Reviewer'));
    host.reviewerDropped?.('/books/1946');
    await waitFor(() => expect(document.title).toBe('1946 — Reviewer'));
  });

  it('the window is small at home and large while reviewing', async () => {
    const setMode = vi.fn(async () => {});

    const { host } = renderApp(<Screen />, {
      http: start(ok(atHome())), desktop: { set_mode: setMode },
    });

    await waitFor(() => expect(setMode).toHaveBeenLastCalledWith(WindowMode.Home));
    host.reviewerDropped?.('/books/1946');
    await waitFor(() => expect(setMode).toHaveBeenLastCalledWith(WindowMode.Review));
  });

  it('the interface is in the language of the settings', async () => {
    const ui = (
      <>
        <Screen />
        <Said text="theme" />
      </>
    );

    renderApp(ui, { http: start(ok(atHome({ language: 'uk' }))) });
    expect(await screen.findByText('Тема')).toBeInTheDocument();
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
    renderApp(<Screen />, { http: start(ok(atHome({ theme: Theme.Dark }))) });
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
  });

  it('the system theme is written on the page as system, for the styles to follow the OS', async () => {
    renderApp(<Screen />, { http: start(ok(atHome({ theme: Theme.System }))) });
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('system'));
  });
});
