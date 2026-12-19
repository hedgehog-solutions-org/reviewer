import { fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import GITHUB_URL from '@domain/github-url';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import HomePage from '@pages/home';
import { appState } from '../../support/app-state';
import deferred from '../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../support/elements';
import fakeHttp, { ok, callsBesidesStartReads } from '../../support/fake-http';
import flush from '../../support/flush';
import renderApp from '../../support/render-app';
import tipOf from '../../support/tips';
import {
  MESSAGES, SEEN, message, served,
} from '../../support/repository-messages';
import { NEWER, noUpdateState, updateState } from '../../support/update-states';
import { t, tc } from '../../support/words';

const UKRAINIAN = Translator.dictionaries[Language.Ukrainian];
const FOLDER_PATH = '/books/1946';
const FOLDER_NAME = '1946';
const MISSING_NAME = '1947';
const PICKED_PATH = '/books/1950';
const VERSION = '1.2.3';
const SPEC = '1.0';
const REFUSAL = 'That folder no longer exists.';
const REFUSAL_OF_DROP = 'gone';

const FOLDERS = [
  { path: FOLDER_PATH, name: FOLDER_NAME, exists: true },
  { path: `/books/${MISSING_NAME}`, name: MISSING_NAME, exists: false },
];

const appStateWithRecent = (more = {}) => appState({ recent: FOLDERS, ...more });
const homeElement = () => getElement('.home');
const recentOpen = (index: number) => allElements('.recent__open')[index]!;
const openButton = () => getElement('.welcome__action--open');
const logo = () => getElement('.welcome__logo');
const wordmark = () => getElement('.welcome__name');

describe('<HomePage>', () => {
  afterEach(() => vi.restoreAllMocks());

  describe('the recent folders', () => {
    it('hides the sidebar when there are no recent folders', () => {
      renderApp(<HomePage />, { state: appState() });
      expect(getElement('.recent')).toHaveAttribute('hidden');
    });

    it('shows the sidebar with the folders in the order the server gives, each with its name and its path read left to right', () => {
      renderApp(<HomePage />, { state: appStateWithRecent() });
      const names = allElements('.recent__name').map((name) => name.textContent);

      expect(getElement('.recent')).not.toHaveAttribute('hidden');
      expect(getElement('.recent__title').textContent).toBe(t('recent'));
      expect(names).toEqual([FOLDER_NAME, MISSING_NAME]);
      expect(getElement('.recent__path', allElements('.recent__item')[0]).textContent).toBe(`\u200e${FOLDER_PATH}`);
    });

    it('an existing folder has its path as its tip and opens when it is clicked', async () => {
      const http = fakeHttp({ 'POST /api/open': ok(appState({ folder: FOLDER_PATH })) });

      const { user } = renderApp(<HomePage />, { state: appStateWithRecent(), http });
      expect(tipOf(recentOpen(0))).toBe(FOLDER_PATH);
      expect(recentOpen(0)).toBeEnabled();
      await user.click(recentOpen(0));

      expect(callsBesidesStartReads(http)).toContainEqual(expect.objectContaining({ path: '/api/open' }));
      expect(callsBesidesStartReads(http)[0]?.body).toEqual({ path: FOLDER_PATH });
    });

    it('marks a folder that no longer exists, says so in its tip and cannot open it', async () => {
      const http = fakeHttp({});
      const { user } = renderApp(<HomePage />, { state: appStateWithRecent(), http });
      const missing = recentOpen(1);

      expect(tipOf(missing)).toBe(t('recentMissing'));
      expect(missing).toBeDisabled();
      expect(missing.closest('li')).toHaveClass('recent__item--missing');
      expect(allElements('.recent__item--missing')).toHaveLength(1);
      await user.click(missing);
      expect(callsBesidesStartReads(http)).toEqual([]);
    });

    it('removes a folder from the list without touching the folder', async () => {
      const fresh = appState({ recent: [FOLDERS[1]!] });
      const http = fakeHttp({ 'DELETE /api/recent': ok(fresh) });
      const { user } = renderApp(<HomePage />, { state: appStateWithRecent(), http });

      const forget = allElements('.recent__forget')[0]!;

      expect(tipOf(forget)).toBe(t('recentForget'));
      expect(forget).toHaveAccessibleName(t('recentForget'));
      await user.click(forget);
      await waitFor(() => expect(callsBesidesStartReads(http)).toHaveLength(1));

      expect(callsBesidesStartReads(http)[0]).toEqual({
        method: 'DELETE', path: '/api/recent', body: { path: FOLDER_PATH },
      });

      await waitFor(() => expect(allElements('.recent__item')).toHaveLength(1));
      expect(getElement('.recent__name').textContent).toBe(MISSING_NAME);
    });
  });

  describe('the open folder button', () => {
    it('picks a folder with the system dialog in the desktop window and opens it, the drop hint shown beside it', async () => {
      const pick = vi.fn(async () => PICKED_PATH);
      const http = fakeHttp({ 'POST /api/open': ok(appState({ folder: PICKED_PATH })) });

      const { user } = renderApp(<HomePage />, {
        state: appState({ desktop: true }), http, desktop: { pick_folder: pick },
      });

      expect(openButton()).toBeEnabled();
      expect(openButton()).toHaveAccessibleName(t('openFolder'));
      expect(tipOf(openButton())).toBeNull();
      expect(getElement('.welcome__drop-hint').textContent).toBe(t('dropHint'));
      await user.click(openButton());
      expect(pick).toHaveBeenCalledOnce();

      await waitFor(() => {
        expect(callsBesidesStartReads(http)[0]?.body).toEqual({ path: PICKED_PATH });
      });
    });

    it('opens nothing when the system dialog is cancelled', async () => {
      const http = fakeHttp({});

      const { user } = renderApp(<HomePage />, {
        state: appState(), http, desktop: { pick_folder: async () => null },
      });

      await user.click(openButton());
      expect(callsBesidesStartReads(http)).toEqual([]);
    });

    it('is disabled with a tip, and the drop hint is not shown, when the server says this is not the desktop window', () => {
      renderApp(<HomePage />, { state: appState({ desktop: false }), desktop: {} });
      expect(openButton()).toBeDisabled();
      expect(tipOf(openButton())).toBe(t('openFolderBrowser'));
      expect(queryElement('.welcome__drop-hint')).toBeNull();
    });

    it('does nothing when the window api is not there yet at the click', async () => {
      const http = fakeHttp({});
      const { user } = renderApp(<HomePage />, { state: appState({ desktop: true }), http });
      await user.click(openButton());
      expect(callsBesidesStartReads(http)).toEqual([]);
    });

    it('reports a bug in the system dialog instead of swallowing it', async () => {
      const report = vi.spyOn(console, 'error').mockImplementation(() => {});
      const bug = new RangeError('a bug');

      const { user } = renderApp(<HomePage />, {
        state: appState(),
        desktop: {
          pick_folder: async () => {
            throw bug;
          },
        },
      });

      await user.click(openButton());
      await waitFor(() => expect(report).toHaveBeenCalledWith(bug));
    });
  });

  describe('the find button', () => {
    it('is enabled and opens the dialog for finding a book or a record', async () => {
      const { user } = renderApp(<HomePage />, { state: appState() });
      const find = getElement('.welcome__action--find');

      expect(find).toBeEnabled();
      expect(queryElement('.dialog.browse')).toBeNull();
      await user.click(find);
      expect(getElement('.dialog.browse')).toBeInTheDocument();
    });
  });

  describe('a folder dragged over the window', () => {
    it('highlights the page while it is over the window, also as it crosses from one element to another, and ends the highlight when it leaves', () => {
      renderApp(<HomePage />, { state: appState() });
      fireEvent.dragEnter(logo());
      expect(homeElement()).toHaveClass('home--dropping');
      fireEvent.dragEnter(wordmark());
      fireEvent.dragLeave(logo());
      expect(homeElement()).toHaveClass('home--dropping');
      fireEvent.dragLeave(wordmark());
      expect(homeElement()).not.toHaveClass('home--dropping');
    });

    it('ends the highlight when the desktop reports a drop, even one that is refused', async () => {
      const http = fakeHttp({
        'POST /api/open': { status: 404, payload: { error: REFUSAL_OF_DROP } },
        'GET /api/state': ok(appState()),
      });

      const { host } = renderApp(<HomePage />, {
        state: appState(), http, desktop: {},
      });

      fireEvent.dragEnter(logo());
      expect(homeElement()).toHaveClass('home--dropping');
      host.reviewerDropped?.('/books/gone');
      await waitFor(() => expect(homeElement()).not.toHaveClass('home--dropping'));
      await waitFor(() => expect(getElement('.welcome__error').textContent).toBe(REFUSAL_OF_DROP));
    });

    it('ends the highlight when it is dropped', () => {
      renderApp(<HomePage />, { state: appState() });
      fireEvent.dragEnter(logo());
      fireEvent.dragEnter(wordmark());
      fireEvent.drop(wordmark());
      expect(homeElement()).not.toHaveClass('home--dropping');
    });
  });

  describe('while a folder opens', () => {
    it('shows that it is opening until the server answers, and nothing about it before', async () => {
      const answer = deferred<RawAnswer>();
      const http = fakeHttp({ 'POST /api/open': () => answer.promise });
      const { user } = renderApp(<HomePage />, { state: appStateWithRecent(), http });

      expect(queryElement('.welcome__opening')).toBeNull();
      await user.click(recentOpen(0));
      const opening = await waitFor(() => getElement('.welcome__opening'));
      expect(opening.textContent).toBe(t('opening'));
      expect(opening.closest('[role="status"]')).toHaveClass('welcome__busy');
      expect(getElement('.spinner', opening)).toHaveAttribute('aria-hidden', 'true');
      answer.resolve(ok(appState({ folder: FOLDER_PATH })));
      await waitFor(() => expect(queryElement('.welcome__opening')).toBeNull());
    });

    it('shows why the server refused, in a box that is hidden while there is no error', async () => {
      const http = fakeHttp({
        'POST /api/open': { status: 404, payload: { error: REFUSAL } },
        'GET /api/state': ok(appStateWithRecent()),
      });

      const { user } = renderApp(<HomePage />, { state: appStateWithRecent(), http });
      expect(getElement('.welcome__error')).toHaveAttribute('hidden');
      await user.click(recentOpen(0));
      await waitFor(() => expect(getElement('.welcome__error').textContent).toBe(REFUSAL));
      expect(getElement('.welcome__error')).not.toHaveAttribute('hidden');
    });
  });

  describe('the foot', () => {
    it('shows the version of the app and of the spec', () => {
      renderApp(<HomePage />, { state: appState({ version: VERSION, spec: SPEC }) });

      expect(getElement('.home-foot__version').textContent)
        .toBe(t('version', { version: VERSION, spec: SPEC }));
    });

    it('has the GitHub button, named by its tip, which opens the app\'s page on GitHub in the browser', async () => {
      const openUrl = vi.fn(async () => {});
      const desktop = { open_url: openUrl };
      const { user } = renderApp(<HomePage />, { state: appState(), desktop });
      const github = getElement('.home-foot__github');

      expect(tipOf(github)).toBe(t('githubOpenTitle'));
      expect(github).toHaveAccessibleName(t('githubOpenTitle'));
      await user.click(github);
      expect(openUrl).toHaveBeenCalledWith(GITHUB_URL);
    });

    it('has the bell beside the GitHub button, with no dot while no message is unseen, and its dialog says there are none', async () => {
      const http = fakeHttp({ [MESSAGES]: served(message('a', { seen: true })) });
      const { user } = renderApp(<HomePage />, { state: appState(), http });
      const bell = getElement('.home-foot__bell');

      expect(bell.nextElementSibling).toBe(getElement('.home-foot__github'));
      await waitFor(() => expect(http.calls.map((call) => call.path)).toContain('/api/messages'));
      expect(tipOf(bell)).toBe(t('repositoryMessagesTitle'));
      expect(getElement('.messages-bell__dot', bell)).not.toBeVisible();
      await user.click(bell);
      expect(getElement('.repository-messages__item')).toBeInTheDocument();
    });

    it('has the bell when no repository speaks 1.1, with no dot, and its dialog says there are no messages', async () => {
      const http = fakeHttp({ [MESSAGES]: served() });
      const { user } = renderApp(<HomePage />, { state: appState(), http });
      const bell = getElement('.home-foot__bell');

      expect(bell).toBeVisible();
      expect(getElement('.messages-bell__dot', bell)).not.toBeVisible();
      await user.click(bell);
      expect(getElement('.repository-messages__none').textContent).toBe(t('repositoryMessagesNone'));
    });

    it('has a dot on the bell when messages are unseen, its tip counts them, and the dialog takes the dot away', async () => {
      const http = fakeHttp({ [MESSAGES]: served(message('a'), message('b')), [SEEN]: ok({}) });
      const { user } = renderApp(<HomePage />, { state: appState(), http });
      const bell = getElement('.home-foot__bell');

      await waitFor(() => expect(getElement('.messages-bell__dot', bell)).toBeVisible());
      expect(tipOf(bell)).toContain(tc(2, 'repositoryMessagesUnseen', { count: 2 }));
      await user.click(bell);
      expect(getElement('.messages-bell__dot', bell)).not.toBeVisible();
      expect(getElement('.dialog.repository-messages')).toBeInTheDocument();
    });

    it('has the settings button with its tip, which opens the settings', async () => {
      const { user } = renderApp(<HomePage />, { state: appState() });
      const settings = getElement('.home-foot__settings');

      expect(tipOf(settings)).toBe(t('settingsOpenTitle'));
      expect(queryElement('.dialog.settings')).toBeNull();
      await user.click(settings);
      expect(getElement('.dialog.settings')).toBeInTheDocument();
    });

    it('says nothing of updates while no newer version is known', async () => {
      const http = fakeHttp({ 'POST /api/update/check': ok(noUpdateState()) });
      renderApp(<HomePage />, { state: appState({ updates: true }), http });
      await flush();
      expect(queryElement('.home-foot__update')).toBeNull();
    });

    it('shows a newer version, also a skipped one, as a control with its tip that opens the update dialog', async () => {
      const http = fakeHttp({ 'POST /api/update/check': ok(updateState({ skipped: true })) });
      const { user } = renderApp(<HomePage />, { state: appState({ updates: true }), http });
      const update = await findElement('.home-foot__update');

      expect(update.textContent).toBe(t('updateNewer', { version: NEWER }));
      expect(tipOf(update)).toBe(t('updateOpenTitle'));
      expect(queryElement('.dialog.update')).toBeNull();
      await user.click(update);
      expect(getElement('.dialog.update')).toBeInTheDocument();
    });

    it('speaks the language of the settings', () => {
      renderApp(<HomePage />, { state: appState({ language: Language.Ukrainian }) });
      expect(getElement('.recent__title').textContent).toBe(UKRAINIAN.recent);
    });
  });
});
