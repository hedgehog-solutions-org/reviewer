import { waitFor } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import Theme from '@domain/app';
import { Page, useApp } from '@contexts/app';
import dialogStack from '@hooks/dialog-stack';
import { appState, reviewingAppState } from '../../support/app-state';
import deferred from '../../support/deferred';
import { getElement } from '../../support/elements';
import fakeHttp, { ok, callsBesidesStartReads } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import { t } from '../../support/words';

const REASON = 'That folder no longer exists.';
const GONE = { status: 404, payload: { error: REASON } };

const Probe = () => {
  const app = useApp();

  const act = (name: string, action: () => Promise<void> | void) => (
    <button
      type="button"
      className={`probe__${name}`}
      onClick={() => {
        action();
      }}
    >
      {name}
    </button>
  );

  return (
    <div>
      <p className="probe__page">{app.page}</p>
      <p className="probe__busy">{app.busy ? 'yes' : 'no'}</p>
      <p className="probe__error">{app.error}</p>
      <p className="probe__recent">{app.state.recent.map((folder) => folder.name).join(', ')}</p>
      <p className="probe__theme">{app.state.theme}</p>
      {act('open', () => app.openFolder('/books/1946'))}
      {act('downloaded', () => app.openDownloaded(reviewingAppState()))}
      {act('back', () => app.backToFolders())}
      {act('forget', () => app.forgetRecent('/books/1946'))}
      {act('dark', () => app.saveSettings({ theme: Theme.Dark }))}
      {act('ukrainian', () => app.saveSettings({ language: 'uk' }))}
      {act('stay', () => app.setLeaveCheck(async () => false))}
      {act('agree', () => app.setLeaveCheck(async () => true))}
      {act('not-responding', () => app.sayNotResponding())}
    </div>
  );
};

const reading = (name: string) => getElement(`.probe__${name}`).textContent;
const click = (user: { click(element: HTMLElement): Promise<void> }, name: string) => user.click(getElement(`.probe__${name}`));
const reads = (name: string, text: string) => waitFor(() => expect(reading(name)).toBe(text));

const flush = () => new Promise((resolve) => {
  setTimeout(resolve, 0);
});

const inTurn = (...answers: (RawAnswer | Promise<RawAnswer>)[]) => () => answers.shift()!;

describe('<AppProvider>', () => {
  it('opening a folder the server refuses shows why and refreshes the recent folders', async () => {
    const fresh = appState({ recent: [{ path: '/books/1947', name: '1947', exists: true }] });
    const http = fakeHttp({ 'POST /api/open': GONE, 'GET /api/state': ok(fresh) });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await click(user, 'open');
    await reads('error', REASON);
    await reads('recent', '1947');
    expect(reading('page')).toBe(Page.Home);

    expect(callsBesidesStartReads(http)).toEqual([
      { method: 'POST', path: '/api/open', body: { path: '/books/1946' } },
      { method: 'GET', path: '/api/state', body: undefined },
    ]);
  });

  it('opening a folder while the server does not answer says it is not responding and ends busy', async () => {
    const http = fakeHttp({ 'POST /api/open': new Error('offline') });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await click(user, 'open');
    await reads('error', t('notResponding'));
    expect(reading('busy')).toBe('no');
  });

  it('opening a folder clears the last error, is busy until the server answers, then reviews it', async () => {
    const opened = deferred<RawAnswer>();
    const http = fakeHttp({ 'POST /api/open': inTurn(GONE, opened.promise), 'GET /api/state': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await click(user, 'open');
    await reads('error', REASON);
    await click(user, 'open');
    await reads('busy', 'yes');
    expect(reading('error')).toBe('');
    opened.resolve(ok(reviewingAppState()));
    await reads('page', Page.Review);
    expect(reading('busy')).toBe('no');
  });

  it('a book downloaded into a folder goes on to that folder, the last error cleared', async () => {
    const http = fakeHttp({ 'POST /api/open': GONE, 'GET /api/state': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await click(user, 'open');
    await reads('error', REASON);
    await click(user, 'downloaded');
    await reads('page', Page.Review);
    expect(reading('error')).toBe('');
  });

  it('going back to the folders asks the review page first and stays when it says no', async () => {
    const http = fakeHttp({ 'POST /api/close': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: reviewingAppState() });
    await click(user, 'stay');
    await click(user, 'back');
    await flush();
    expect(callsBesidesStartReads(http)).toEqual([]);
    expect(reading('page')).toBe(Page.Review);
  });

  it('going back to the folders closes the folder and shows the home page once the review page agrees', async () => {
    const http = fakeHttp({ 'POST /api/close': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: reviewingAppState() });
    await click(user, 'agree');
    await click(user, 'back');
    await reads('page', Page.Home);
    expect(callsBesidesStartReads(http)).toEqual([{ method: 'POST', path: '/api/close', body: undefined }]);
  });

  it('going back to the folders with no review page asking leaves at once', async () => {
    const http = fakeHttp({ 'POST /api/close': ok(appState()) });
    const { user } = renderApp(<Probe />, { http, state: reviewingAppState() });
    await click(user, 'back');
    await reads('page', Page.Home);
  });

  it('a folder the server does not close stays on the review page', async () => {
    const http = fakeHttp({ 'POST /api/close': new Error('offline') });
    const { user } = renderApp(<Probe />, { http, state: reviewingAppState() });
    await click(user, 'back');
    await waitFor(() => expect(callsBesidesStartReads(http)).toHaveLength(1));
    await flush();
    expect(reading('page')).toBe(Page.Review);
  });

  it('a folder dropped on the window is opened only while the home page is shown', async () => {
    const http = fakeHttp({ 'POST /api/open': ok(reviewingAppState()) });
    const { host } = renderApp(<Probe />, { http, state: appState(), desktop: {} });
    host.reviewerDropped?.('/books/1946');
    await reads('page', Page.Review);
    host.reviewerDropped?.('/books/1947');
    await flush();

    expect(callsBesidesStartReads(http)).toEqual([
      { method: 'POST', path: '/api/open', body: { path: '/books/1946' } },
    ]);
  });

  it('a folder dropped on the window while a dialog is shown opens nothing under it', async () => {
    const http = fakeHttp({ 'POST /api/open': ok(reviewingAppState()) });
    const { host } = renderApp(<Probe />, { http, state: appState(), desktop: {} });

    const leave = dialogStack.join({
      root: () => null, cancel: () => {}, forceCancel: () => {}, cycle: () => {},
    });

    host.reviewerDropped?.('/books/1946');
    await flush();
    leave();
    expect(callsBesidesStartReads(http)).toEqual([]);
    expect(reading('page')).toBe(Page.Home);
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
    expect(callsBesidesStartReads(http)).toEqual([]);
  });

  it('closing the window asks the review page first and closes only when it agrees', async () => {
    const closeNow = vi.fn(async () => {});

    const { user, host } = renderApp(<Probe />, {
      state: reviewingAppState(), desktop: { close_now: closeNow },
    });

    await click(user, 'stay');
    await host.reviewerRequestClose?.();
    expect(closeNow).not.toHaveBeenCalled();
    await click(user, 'agree');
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
    expect(reading('recent')).toBe('1946');
    await click(user, 'forget');
    await reads('recent', '');
    expect(callsBesidesStartReads(http)[0]?.body).toEqual({ path: '/books/1946' });
  });

  it('a changed setting takes effect before the server answers, and is sent to be saved', async () => {
    const saved = deferred<RawAnswer>();
    const http = fakeHttp({ 'PUT /api/settings': () => saved.promise });
    const { user } = renderApp(<Probe />, { http, state: appState() });
    await click(user, 'dark');
    await reads('theme', 'dark');
    expect(callsBesidesStartReads(http)[0]?.body).toEqual({ theme: 'dark' });
    saved.resolve(ok(appState({ theme: Theme.Dark, recent: reviewingAppState().recent })));
    await flush();
    expect(reading('recent')).toBe('');
  });

  it('a setting the server refuses or does not save stays as chosen, and no error is shown', async () => {
    const http = fakeHttp({
      'PUT /api/settings': inTurn({ status: 500, payload: { error: 'disk full' } }),
    });

    const { user } = renderApp(<Probe />, { http, state: appState() });
    await click(user, 'dark');
    await waitFor(() => expect(callsBesidesStartReads(http)).toHaveLength(1));
    await flush();
    expect(reading('theme')).toBe('dark');
    expect(reading('error')).toBe('');
  });

  it('the app can be told the server is not responding, and says so', async () => {
    const { user } = renderApp(<Probe />, { state: reviewingAppState() });
    await click(user, 'not-responding');
    await reads('error', t('notResponding'));
  });

  it('changing the language clears the error, which was in the old language', async () => {
    const http = fakeHttp({
      'POST /api/open': GONE,
      'GET /api/state': ok(appState()),
      'PUT /api/settings': ok(appState({ language: 'uk' })),
    });

    const { user } = renderApp(<Probe />, { http, state: appState() });
    await click(user, 'open');
    await reads('error', REASON);
    await click(user, 'ukrainian');
    await reads('error', '');
  });
});
