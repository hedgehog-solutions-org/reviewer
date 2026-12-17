import { waitFor } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { UpdateObstacle, UpdateProblem, UpdateStatus } from '@domain/update';
import HomePage from '@pages/home';
import type { WindowApi } from '@platform/desktop-bridge';
import type { UpdateState } from '@typings/update';
import { appState } from '../../../../support/app-state';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import fakeHttp, { ok } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import {
  MEGABYTES_80, NEWER, RELEASE_PAGE, RUNNING, updateState,
} from '../../../../support/update-states';
import { t } from '../../../../support/words';

const LINKED = 'https://example.org/manual';
const LINK_WORDS = 'the manual';
const CODE_WORDS = 't.json';
const NOTES_WITH_LINK = `### Added\n\n- Read [${LINK_WORDS}](${LINKED}) and \`${CODE_WORDS}\`.\n- Two\n  lines.\n`;
const LINKED_RELEASE = { version: NEWER, notes: NOTES_WITH_LINK, page: RELEASE_PAGE };

type Routes = Record<string, RawAnswer>;

const BECOMING_READY: Routes = {
  'POST /api/update/download': ok(updateState({ status: UpdateStatus.Installing })),
  'GET /api/update': ok(updateState({ status: UpdateStatus.Ready })),
};

const offering = async (
  state: UpdateState,
  routes: Routes = {},
  window: Partial<WindowApi> = {},
) => {
  const openUrl = vi.fn(async () => {});
  const http = fakeHttp({ 'POST /api/update/check': ok(state), ...routes });
  const desktop = { open_url: openUrl, ...window };
  const view = renderApp(<HomePage />, { state: appState({ updates: true }), http, desktop });
  await findElement('.dialog.update');

  return { ...view, http, openUrl };
};

const button = (name: string) => queryElement(`.update__${name}`);

describe('<UpdateDialog>', () => {
  describe('the offer', () => {
    it('names the new version and the running one, and offers update, later and skip', async () => {
      await offering(updateState());
      expect(getElement('.update__versions').textContent).toBe(t('updateVersions', { version: NEWER, running: RUNNING }));
      expect(button('install')?.textContent).toBe(t('updateInstall'));
      expect(button('later')?.textContent).toBe(t('updateLater'));
      expect(button('skip')?.textContent).toBe(t('updateSkip'));
      expect(button('page')).toBeNull();
    });

    it('draws the release\'s notes as elements', async () => {
      await offering(updateState({ release: LINKED_RELEASE }));
      expect(getElement('.release-notes__heading').tagName).toBe('H4');

      expect(allElements('.release-notes__item').map((item) => item.textContent))
        .toEqual([`Read ${LINK_WORDS} and ${CODE_WORDS}.`, 'Two lines.']);

      expect(getElement('.release-notes__code').textContent).toBe(CODE_WORDS);
    });

    it('opens a link of the notes in the browser', async () => {
      const { user, openUrl } = await offering(updateState({ release: LINKED_RELEASE }));
      await user.click(getElement('.release-notes__link'));
      expect(openUrl).toHaveBeenCalledWith(LINKED);
    });

    it('later closes it', async () => {
      const { user } = await offering(updateState());
      await user.click(button('later')!);
      expect(queryElement('.dialog.update')).toBeNull();
    });

    it('skipping sends the version and closes it', async () => {
      const { user, http } = await offering(updateState(), { 'POST /api/update/skip': ok(updateState({ skipped: true })) });
      await user.click(button('skip')!);
      expect(queryElement('.dialog.update')).toBeNull();
      await waitFor(() => expect(http.calls).toContainEqual({ method: 'POST', path: '/api/update/skip', body: { version: NEWER } }));
    });

    it('has no skip for a version skipped already', async () => {
      const http = fakeHttp({ 'POST /api/update/check': ok(updateState({ skipped: true })) });
      const { user } = renderApp(<HomePage />, { state: appState({ updates: true }), http });
      await user.click(await findElement('.home-foot__update'));
      expect(button('skip')).toBeNull();
      expect(button('install')).not.toBeNull();
    });
  });

  describe('updating', () => {
    it('shows the download\'s progress and a cancel that stops it', async () => {
      const progress = { received: 20_000_000, total: MEGABYTES_80 };
      const downloading = updateState({ status: UpdateStatus.Downloading, progress });

      const { user, http } = await offering(updateState(), {
        'POST /api/update/download': ok(downloading),
        'GET /api/update': ok(downloading),
        'POST /api/update/cancel': ok(updateState()),
      });

      await user.click(button('install')!);
      const bar = await findElement<HTMLProgressElement>('.update__progress');

      expect(bar.value).toBe(20_000_000);
      expect(bar.max).toBe(MEGABYTES_80);
      expect(getElement('.update__wait-words').textContent).toBe(t('updateDownloading', { received: '20.0', total: '80.0' }));
      expect(button('later')).toBeNull();
      await user.click(button('cancel')!);
      await waitFor(() => expect(button('install')).not.toBeNull());
      expect(http.calls).toContainEqual({ method: 'POST', path: '/api/update/cancel', body: undefined });
    });

    it('says it is getting the new version ready, and then that it restarts', async () => {
      const { user } = await offering(updateState(), BECOMING_READY, { restart: async () => true });
      await user.click(button('install')!);
      await waitFor(() => expect(getElement('.update__wait-words').textContent).toBe(t('updateInstalling')));
      await waitFor(() => expect(getElement('.update__wait-words').textContent).toBe(t('updateRestarting')));
      expect(queryElement('.update__buttons')).toBeNull();
    });

    it('when the app does not close, says the new version is ready, to restart now or later', async () => {
      const restart = vi.fn(async () => false);
      const { user } = await offering(updateState(), BECOMING_READY, { restart });
      await user.click(button('install')!);
      await waitFor(() => expect(getElement('.update__said').textContent).toBe(t('updateReady')));
      expect(button('restart')?.textContent).toBe(t('updateRestart'));
      await user.click(button('restart')!);
      expect(restart).toHaveBeenCalledTimes(2);
      await user.click(button('later')!);
      expect(queryElement('.dialog.update')).toBeNull();
    });

    it('a failure says what happened and offers the release page instead', async () => {
      const failed = updateState({ status: UpdateStatus.Failed, problem: UpdateProblem.Mismatch });
      const { user, openUrl } = await offering(updateState(), { 'POST /api/update/download': ok(failed) });
      await user.click(button('install')!);
      await waitFor(() => expect(getElement('.update__said').textContent).toBe(t('updateMismatch')));
      expect(button('install')).toBeNull();
      expect(button('later')?.textContent).toBe(t('close'));
      await user.click(button('page')!);
      expect(openUrl).toHaveBeenCalledWith(RELEASE_PAGE);
    });
  });

  describe('a copy that cannot update itself', () => {
    it('run from source, it says so and offers the release page instead of updating', async () => {
      const { user, openUrl } = await offering(updateState({ obstacle: UpdateObstacle.Source }));
      expect(getElement('.update__said').textContent).toBe(t('updateFromSource'));
      expect(button('install')).toBeNull();
      expect(button('skip')).not.toBeNull();
      await user.click(button('page')!);
      expect(openUrl).toHaveBeenCalledWith(RELEASE_PAGE);
    });

    it('in a folder that cannot be written, it says so', async () => {
      await offering(updateState({ obstacle: UpdateObstacle.ReadOnly }));
      expect(getElement('.update__said').textContent).toBe(t('updateReadOnly'));
    });
  });
});
