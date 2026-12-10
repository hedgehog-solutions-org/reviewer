import { screen, waitFor } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import Theme from '@domain/app';
import { useApp } from '@contexts/app';
import { appState, reviewingAppState } from '../../support/app-state';
import deferred from '../../support/deferred';
import fakeHttp, { ok } from '../../support/fake-http';
import renderApp from '../../support/render-app';

const NOT_RESPONDING = 'Reviewer is not responding. Close the app and open it again.';
const GONE = { status: 404, payload: { error: 'That folder no longer exists.' } };

const Probe = () => {
  const app = useApp();

  const act = (name: string, action: () => Promise<void> | void) => (
    <button
      type="button"
      onClick={() => {
        action();
      }}
    >
      {name}
    </button>
  );

  return (
    <div>
      <p>{`page: ${app.page}`}</p>
      <p>{`busy: ${app.busy ? 'yes' : 'no'}`}</p>
      <p>{`error: ${app.error}`}</p>
      <p>{`recent: ${app.state.recent.map((folder) => folder.name).join(', ')}`}</p>
      <p>{`theme: ${app.state.theme}`}</p>
      {act('open', () => app.openFolder('/books/1946'))}
      {act('downloaded', () => app.openDownloaded(reviewingAppState()))}
      {act('back', () => app.backToFolders())}
      {act('forget', () => app.forgetRecent('/books/1946'))}
      {act('dark', () => app.saveSettings({ theme: Theme.Dark }))}
      {act('ukrainian', () => app.saveSettings({ language: 'uk' }))}
      {act('stay', () => app.setLeaveCheck(async () => false))}
      {act('agree', () => app.setLeaveCheck(async () => true))}
      {act('not responding', () => app.sayNotResponding())}
    </div>
  );
};

const flush = () => new Promise((resolve) => {
  setTimeout(resolve, 0);
});

const inTurn = (...answers: (RawAnswer | Promise<RawAnswer>)[]) => () => answers.shift()!;

describe('the app context', () => {
  it('opening a folder the server refuses shows why and refreshes the recent folders', async () => {
    const fresh = appState({ recent: [{ path: '/books/1947', name: '1947', exists: true }] });
    const http = fakeHttp({ 'POST /api/open': GONE, 'GET /api/state': ok(fresh) });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await user.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByText('error: That folder no longer exists.')).toBeInTheDocument();
    expect(await screen.findByText('recent: 1947')).toBeInTheDocument();
    expect(screen.getByText('page: home')).toBeInTheDocument();

    expect(http.calls).toEqual([
      { method: 'POST', path: '/api/open', body: { path: '/books/1946' } },
      { method: 'GET', path: '/api/state', body: undefined },
    ]);
  });

  it('opening a folder while the server does not answer says it is not responding and ends busy', async () => {
    const http = fakeHttp({ 'POST /api/open': new Error('offline') });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await user.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByText(`error: ${NOT_RESPONDING}`)).toBeInTheDocument();
    expect(screen.getByText('busy: no')).toBeInTheDocument();
  });

  it('opening a folder clears the last error, is busy until the server answers, then reviews it', async () => {
    const opened = deferred<RawAnswer>();
    const http = fakeHttp({ 'POST /api/open': inTurn(GONE, opened.promise), 'GET /api/state': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await user.click(screen.getByRole('button', { name: 'open' }));
    await screen.findByText('error: That folder no longer exists.');
    await user.click(screen.getByRole('button', { name: 'open' }));
    expect(await screen.findByText('busy: yes')).toBeInTheDocument();
    expect(screen.getByText('error:')).toBeInTheDocument();
    opened.resolve(ok(reviewingAppState()));
    expect(await screen.findByText('page: review')).toBeInTheDocument();
    expect(screen.getByText('busy: no')).toBeInTheDocument();
  });

  it('a book downloaded into a folder goes on to that folder, the last error cleared', async () => {
    const http = fakeHttp({ 'POST /api/open': GONE, 'GET /api/state': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await user.click(screen.getByRole('button', { name: 'open' }));
    await screen.findByText('error: That folder no longer exists.');
    await user.click(screen.getByRole('button', { name: 'downloaded' }));
    expect(await screen.findByText('page: review')).toBeInTheDocument();
    expect(screen.getByText('error:')).toBeInTheDocument();
  });

  it('going back to the folders asks the review page first and stays when it says no', async () => {
    const http = fakeHttp({ 'POST /api/close': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: reviewingAppState() });
    await user.click(screen.getByRole('button', { name: 'stay' }));
    await user.click(screen.getByRole('button', { name: 'back' }));
    await flush();
    expect(http.calls).toEqual([]);
    expect(screen.getByText('page: review')).toBeInTheDocument();
  });

  it('going back to the folders closes the folder and shows the home page once the review page agrees', async () => {
    const http = fakeHttp({ 'POST /api/close': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: reviewingAppState() });
    await user.click(screen.getByRole('button', { name: 'agree' }));
    await user.click(screen.getByRole('button', { name: 'back' }));
    expect(await screen.findByText('page: home')).toBeInTheDocument();
    expect(http.calls).toEqual([{ method: 'POST', path: '/api/close', body: undefined }]);
  });

  it('going back to the folders with no review page asking leaves at once', async () => {
    const http = fakeHttp({ 'POST /api/close': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: reviewingAppState() });
    await user.click(screen.getByRole('button', { name: 'back' }));
    expect(await screen.findByText('page: home')).toBeInTheDocument();
  });

  it('a folder the server does not close stays on the review page', async () => {
    const http = fakeHttp({ 'POST /api/close': new Error('offline') });
    const { user } = renderApp(<Probe />, { http, state: reviewingAppState() });
    await user.click(screen.getByRole('button', { name: 'back' }));
    await waitFor(() => expect(http.calls).toHaveLength(1));
    await flush();
    expect(screen.getByText('page: review')).toBeInTheDocument();
  });

  it('a folder dropped on the window is opened only while the home page is shown', async () => {
    const http = fakeHttp({ 'POST /api/open': ok(reviewingAppState()) });
    const { host } = renderApp(<Probe />, { http, state: appState(), desktop: {} });
    host.reviewerDropped?.('/books/1946');
    expect(await screen.findByText('page: review')).toBeInTheDocument();
    host.reviewerDropped?.('/books/1947');
    await flush();

    expect(http.calls).toEqual([
      { method: 'POST', path: '/api/open', body: { path: '/books/1946' } },
    ]);
  });

  it('a bug while opening a dropped folder is reported, not swallowed', async () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bug = new RangeError('a bug');

    const http = fakeHttp({
      'POST /api/open': () => {
        throw bug;
      },
    });

    const { host } = renderApp(<Probe />, { http, state: appState(), desktop: {} });
    host.reviewerDropped?.('/books/1946');
    await waitFor(() => expect(report).toHaveBeenCalledWith(bug));
  });

  it('a drop that names no folder opens nothing', async () => {
    const http = fakeHttp({ 'POST /api/open': ok(reviewingAppState()) });
    const { host } = renderApp(<Probe />, { http, state: appState(), desktop: {} });
    host.reviewerDropped?.('');
    await flush();
    expect(http.calls).toEqual([]);
  });

  it('closing the window asks the review page first and closes only when it agrees', async () => {
    const closeNow = vi.fn(async () => {});

    const { user, host } = renderApp(<Probe />, {
      state: reviewingAppState(), desktop: { close_now: closeNow },
    });

    await user.click(screen.getByRole('button', { name: 'stay' }));
    await host.reviewerRequestClose?.();
    expect(closeNow).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'agree' }));
    await host.reviewerRequestClose?.();
    expect(closeNow).toHaveBeenCalledOnce();
  });

  it('closing the window with no review page asking closes at once', async () => {
    const closeNow = vi.fn(async () => {});
    const { host } = renderApp(<Probe />, { state: appState(), desktop: { close_now: closeNow } });
    await host.reviewerRequestClose?.();
    expect(closeNow).toHaveBeenCalledOnce();
  });

  it('forgetting a recent folder takes the recent folders the server answers', async () => {
    const http = fakeHttp({ 'DELETE /api/recent': ok(appState()) });
    const state = appState({ recent: reviewingAppState().recent });
    const { user } = renderApp(<Probe />, { http, state });
    expect(screen.getByText('recent: 1946')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'forget' }));
    expect(await screen.findByText('recent:')).toBeInTheDocument();
    expect(http.calls[0]?.body).toEqual({ path: '/books/1946' });
  });

  it('a changed setting takes effect before the server answers, and is sent to be saved', async () => {
    const saved = deferred<RawAnswer>();
    const http = fakeHttp({ 'PUT /api/settings': () => saved.promise });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await user.click(screen.getByRole('button', { name: 'dark' }));
    expect(await screen.findByText('theme: dark')).toBeInTheDocument();
    expect(http.calls[0]?.body).toEqual({ theme: 'dark' });
    saved.resolve(ok(appState({ theme: Theme.Dark, recent: reviewingAppState().recent })));
    await flush();
    expect(screen.getByText('recent:')).toBeInTheDocument();
  });

  it('a setting the server refuses or does not save stays as chosen, and no error is shown', async () => {
    const http = fakeHttp({
      'PUT /api/settings': inTurn({ status: 500, payload: { error: 'disk full' } }),
    });

    const { user } = renderApp(<Probe />, { http, state: appState() });
    await user.click(screen.getByRole('button', { name: 'dark' }));
    await waitFor(() => expect(http.calls).toHaveLength(1));
    await flush();
    expect(screen.getByText('theme: dark')).toBeInTheDocument();
    expect(screen.getByText('error:')).toBeInTheDocument();
  });

  it('the app can be told the server is not responding, and says so', async () => {
    const { user } = renderApp(<Probe />, { state: reviewingAppState() });
    await user.click(screen.getByRole('button', { name: 'not responding' }));
    expect(await screen.findByText(`error: ${NOT_RESPONDING}`)).toBeInTheDocument();
  });

  it('changing the language clears the error, which was in the old language', async () => {
    const http = fakeHttp({
      'POST /api/open': GONE,
      'GET /api/state': ok(appState()),
      'PUT /api/settings': ok(appState({ language: 'uk' })),
    });

    const { user } = renderApp(<Probe />, { http, state: appState() });
    await user.click(screen.getByRole('button', { name: 'open' }));
    await screen.findByText('error: That folder no longer exists.');
    await user.click(screen.getByRole('button', { name: 'ukrainian' }));
    expect(await screen.findByText('error:')).toBeInTheDocument();
  });
});
