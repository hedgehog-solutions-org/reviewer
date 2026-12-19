import { waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import Dialog from '@components/dialog';
import { useApp } from '@contexts/app';
import { useUpdate } from '@contexts/update';
import { UpdateStatus } from '@domain/update';
import { appState, reviewingAppState } from '../../support/app-state';
import deferred from '../../support/deferred';
import { getElement } from '../../support/elements';
import fakeHttp, { callsBesidesStartReads, ok } from '../../support/fake-http';
import flush from '../../support/flush';
import renderApp from '../../support/render-app';
import {
  NEWER, RELEASE_PAGE, noUpdateState, updateState,
} from '../../support/update-states';

const OTHER_DIALOG = 'Another dialog';
const OFFER_DIALOG = 'The offer';

const Probe = () => {
  const update = useUpdate();
  const app = useApp();
  const [dialog, setDialog] = useState(false);

  const act = (name: string, action: () => void) => (
    <button type="button" className={`probe__${name}`} onClick={action}>{name}</button>
  );

  return (
    <div>
      <p className="probe__status">{update.state?.status ?? ''}</p>
      <p className="probe__shown">{update.shown ? 'yes' : 'no'}</p>
      <p className="probe__newer">{update.newer ? 'yes' : 'no'}</p>
      <p className="probe__restarting">{update.restarting ? 'yes' : 'no'}</p>
      {act('open', update.open)}
      {act('later', update.later)}
      {act('skip', update.skip)}
      {act('install', update.install)}
      {act('cancel', update.cancel)}
      {act('page', update.openPage)}
      {act('restart', update.restart)}
      {act('stay', () => app.setLeaveCheck(async () => false))}
      {act('agree', () => app.setLeaveCheck(null))}
      {act('back', app.backToFolders)}
      {act('dialog', () => setDialog(true))}
      {update.shown && <Dialog title={OFFER_DIALOG} onCancel={update.later} />}
      {dialog && (
        <Dialog title={OTHER_DIALOG} onCancel={() => setDialog(false)}>
          <button type="button" className="probe__close-dialog" onClick={() => setDialog(false)}>x</button>
        </Dialog>
      )}
    </div>
  );
};

const reading = (name: string) => getElement(`.probe__${name}`).textContent;
const reads = (name: string, text: string) => waitFor(() => expect(reading(name)).toBe(text));

// WHY: an offer that waits is tried again every second.
const readsInTime = (name: string, text: string) => waitFor(
  () => expect(reading(name)).toBe(text),
  { timeout: 3000 },
);

const homeState = () => appState({ updates: true });
const inTurn = (...answers: RawAnswer[]) => () => answers.shift() ?? answers[answers.length - 1]!;

describe('<UpdateProvider>', () => {
  it('asks nothing of a server that has no updates', async () => {
    const http = fakeHttp({});
    renderApp(<Probe />, { http, state: appState() });
    await flush();
    expect(callsBesidesStartReads(http)).toEqual([]);
  });

  it('asks for the latest release once, at the start', async () => {
    const http = fakeHttp({ 'POST /api/update/check': ok(updateState()) });
    renderApp(<Probe />, { http, state: homeState() });
    await reads('status', UpdateStatus.Available);
    await flush();

    expect(callsBesidesStartReads(http))
      .toEqual([{ method: 'POST', path: '/api/update/check', body: undefined }]);
  });

  it('offers a newer release on the home screen by itself', async () => {
    renderApp(<Probe />, { http: fakeHttp({ 'POST /api/update/check': ok(updateState()) }), state: homeState() });
    await reads('shown', 'yes');
    expect(reading('newer')).toBe('yes');
  });

  it.each([
    ['no newer release', ok(noUpdateState())],
    ['a skipped one', ok(updateState({ skipped: true }))],
    ['a server that cannot say', { status: 404, payload: {} }],
  ])('offers nothing for %s', async (_, answer) => {
    renderApp(<Probe />, { http: fakeHttp({ 'POST /api/update/check': answer }), state: homeState() });
    await flush();
    expect(reading('shown')).toBe('no');
  });

  it('a skipped release is still known, so the home foot can open it', async () => {
    const http = fakeHttp({ 'POST /api/update/check': ok(updateState({ skipped: true })) });
    const { user } = renderApp(<Probe />, { http, state: homeState() });
    await reads('newer', 'yes');
    await user.click(getElement('.probe__open'));
    expect(reading('shown')).toBe('yes');
  });

  it('waits for another dialog to close before it offers', async () => {
    const answer = deferred<RawAnswer>();
    const http = fakeHttp({ 'POST /api/update/check': () => answer.promise });
    const { user } = renderApp(<Probe />, { http, state: homeState() });
    await user.click(getElement('.probe__dialog'));
    answer.resolve(ok(updateState()));
    await flush();
    expect(reading('shown')).toBe('no');
    await user.click(getElement('.probe__close-dialog'));
    await readsInTime('shown', 'yes');
  });

  it('waits for the home screen before it offers', async () => {
    const http = fakeHttp({
      'POST /api/update/check': ok(updateState()),
      'POST /api/close': ok(homeState()),
    });

    const { user } = renderApp(<Probe />, { http, state: reviewingAppState({ updates: true }) });
    await reads('newer', 'yes');
    await flush();
    expect(reading('shown')).toBe('no');
    await user.click(getElement('.probe__back'));
    await readsInTime('shown', 'yes');
  });

  it('later closes the offer, and it is not made again in this run', async () => {
    const http = fakeHttp({ 'POST /api/update/check': ok(updateState()) });
    const { user } = renderApp(<Probe />, { http, state: homeState() });
    await reads('shown', 'yes');
    await user.click(getElement('.probe__later'));

    await new Promise((resolve) => {
      setTimeout(resolve, 1200);
    });

    expect(reading('shown')).toBe('no');
  });

  it('skipping sends the version and closes the offer', async () => {
    const http = fakeHttp({
      'POST /api/update/check': ok(updateState()),
      'POST /api/update/skip': ok(updateState({ skipped: true })),
    });

    const { user } = renderApp(<Probe />, { http, state: homeState() });
    await reads('shown', 'yes');
    await user.click(getElement('.probe__skip'));
    expect(reading('shown')).toBe('no');
    await waitFor(() => expect(http.calls).toContainEqual({ method: 'POST', path: '/api/update/skip', body: { version: NEWER } }));
  });

  it('updating follows the download until the new version is ready, then restarts the app', async () => {
    const restart = vi.fn(async () => true);

    const http = fakeHttp({
      'POST /api/update/check': ok(updateState()),
      'POST /api/update/download': ok(updateState({ status: UpdateStatus.Downloading })),
      'GET /api/update': inTurn(
        ok(updateState({
          status: UpdateStatus.Downloading, progress: { received: 10, total: 20 },
        })),
        ok(updateState({ status: UpdateStatus.Installing })),
        ok(updateState({ status: UpdateStatus.Ready })),
      ),
    });

    const { user } = renderApp(<Probe />, { http, state: homeState(), desktop: { restart } });
    await reads('shown', 'yes');
    await user.click(getElement('.probe__install'));
    await reads('status', UpdateStatus.Downloading);
    // WHY: the state is asked for every half second until the new version is ready.
    await waitFor(() => expect(reading('status')).toBe(UpdateStatus.Ready), { timeout: 5000 });
    await waitFor(() => expect(restart).toHaveBeenCalledTimes(1));
    await reads('restarting', 'yes');
  });

  describe('restarting into the new version', () => {
    const readyOptions = (restart: () => Promise<boolean>) => ({
      http: fakeHttp({
        'POST /api/update/check': ok(updateState()),
        'POST /api/update/download': ok(updateState({ status: UpdateStatus.Installing })),
        'GET /api/update': ok(updateState({ status: UpdateStatus.Ready })),
      }),
      state: homeState(),
      desktop: { restart },
    });

    it('a page that does not agree to leave keeps the window, and the restart is left to press', async () => {
      const restart = vi.fn(async () => true);
      const { user } = renderApp(<Probe />, readyOptions(restart));
      await reads('shown', 'yes');
      await user.click(getElement('.probe__stay'));
      await user.click(getElement('.probe__install'));
      await readsInTime('status', UpdateStatus.Ready);
      await flush();
      expect(restart).not.toHaveBeenCalled();
      expect(reading('restarting')).toBe('no');
      await user.click(getElement('.probe__agree'));
      await user.click(getElement('.probe__restart'));
      await waitFor(() => expect(restart).toHaveBeenCalledTimes(1));
    });

    it('an app that does not close leaves the restart to press', async () => {
      const restart = vi.fn(async () => false);
      const { user } = renderApp(<Probe />, readyOptions(restart));
      await reads('shown', 'yes');
      await user.click(getElement('.probe__install'));
      await waitFor(() => expect(restart).toHaveBeenCalledTimes(1), { timeout: 3000 });
      await reads('restarting', 'no');
    });

    it('nothing restarts by itself once the dialog is closed', async () => {
      const restart = vi.fn(async () => true);
      const { user } = renderApp(<Probe />, readyOptions(restart));
      await reads('shown', 'yes');
      await user.click(getElement('.probe__install'));
      await user.click(getElement('.probe__later'));
      await readsInTime('status', UpdateStatus.Ready);
      await user.click(getElement('.probe__open'));
      await flush();
      expect(restart).not.toHaveBeenCalled();
    });

    it('a cancel pressed as the download ended is kept: no restart follows', async () => {
      const restart = vi.fn(async () => true);
      const stopped = deferred<RawAnswer>();

      const http = fakeHttp({
        'POST /api/update/check': ok(updateState({ status: UpdateStatus.Downloading })),
        'GET /api/update': ok(updateState({ status: UpdateStatus.Ready })),
        'POST /api/update/cancel': () => stopped.promise,
      });

      const { user } = renderApp(<Probe />, { http, state: homeState(), desktop: { restart } });
      await reads('status', UpdateStatus.Downloading);
      await user.click(getElement('.probe__open'));
      await user.click(getElement('.probe__cancel'));
      await readsInTime('status', UpdateStatus.Ready);
      stopped.resolve(ok(updateState()));
      await reads('status', UpdateStatus.Available);
      expect(restart).not.toHaveBeenCalled();
    });
  });

  it('a download that is cancelled is asked to stop', async () => {
    const http = fakeHttp({
      'POST /api/update/check': ok(updateState({ status: UpdateStatus.Downloading })),
      'POST /api/update/cancel': ok(updateState()),
      'GET /api/update': ok(updateState({ status: UpdateStatus.Downloading })),
    });

    const { user } = renderApp(<Probe />, { http, state: homeState() });
    await reads('status', UpdateStatus.Downloading);
    await user.click(getElement('.probe__cancel'));
    await reads('status', UpdateStatus.Available);
    expect(http.calls).toContainEqual({ method: 'POST', path: '/api/update/cancel', body: undefined });
  });

  it('a download the server refuses leaves the state as the server says it', async () => {
    const http = fakeHttp({
      'POST /api/update/check': ok(updateState()),
      'POST /api/update/download': { status: 409, payload: { error: 'there is no update to download' } },
      'GET /api/update': ok(updateState({ status: UpdateStatus.Ready })),
    });

    const { user } = renderApp(<Probe />, { http, state: homeState() });
    await reads('shown', 'yes');
    await user.click(getElement('.probe__install'));
    await reads('status', UpdateStatus.Ready);
  });

  it('opens the release page in the browser', async () => {
    const openUrl = vi.fn(async () => {});
    const http = fakeHttp({ 'POST /api/update/check': ok(updateState()) });
    const desktop = { open_url: openUrl };
    const { user } = renderApp(<Probe />, { http, state: homeState(), desktop });
    await reads('newer', 'yes');
    await user.click(getElement('.probe__page'));
    expect(openUrl).toHaveBeenCalledWith(RELEASE_PAGE);
  });
});
