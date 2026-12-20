import { fireEvent, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { DetailsProvider } from '@contexts/details';
import { EditingProvider } from '@contexts/editing';
import { IssuesProvider } from '@contexts/issues';
import { SyncProvider } from '@contexts/sync';
import Topbar from '@pages/review/components/topbar';
import { appState, reviewingAppState } from '../../../../support/app-state';
import { entry, payload } from '../../../../support/books';
import { getElement } from '../../../../support/elements';
import fakeHttp, { ok, type Route } from '../../../../support/fake-http';
import { BOOK_A_OPEN } from '../../../../support/mount-review';
import renderApp from '../../../../support/render-app';
import {
  MESSAGES, SEEN, message, served,
} from '../../../../support/repository-messages';
import { ReviewProbe, ReviewProviders, press } from '../../../../support/review-probe';
import { linked } from '../../../../support/sync-views';
import tipOf from '../../../../support/tips';
import { t, tc } from '../../../../support/words';

const FOLDER_PATH = '/books/1946';
const FOLDER_NAME = '1946';
const BOOK_TITLE = 'Births 1946';
const SYNC_CHECK = '/api/books/a/sync/check';

const mount = (routes: Record<string, Route> = {}) => {
  const http = fakeHttp({
    'GET /api/books': ok([entry('a')]),
    'GET /api/books/a': ok(payload()),
    'PUT /api/position': ok({}),
    'POST /api/close': ok(appState()),
    'GET /api/books/a/sync': ok(linked()),
    ...routes,
  });

  const ui = (
    <ReviewProviders>
      <EditingProvider>
        <SyncProvider>
          <DetailsProvider>
            <IssuesProvider>
              <Topbar />
            </IssuesProvider>
          </DetailsProvider>
          <ReviewProbe />
        </SyncProvider>
      </EditingProvider>
    </ReviewProviders>
  );

  const state = reviewingAppState({ folder: FOLDER_PATH, name: FOLDER_NAME });

  return { http, ...renderApp(ui, { http, state }) };
};

const back = () => getElement('.topbar__back');

describe('<Topbar>', () => {
  it('names the open folder after the app\'s name, with its path as its tip', () => {
    mount();
    const folder = getElement('.topbar__folder');
    const dot = getElement('.topbar__dot');

    expect(getElement('.topbar__name').nextElementSibling).toBe(dot);
    expect(dot).toHaveTextContent('·');
    expect(dot.nextElementSibling).toBe(folder);
    expect(folder.firstElementChild?.tagName).toBe('svg');
    expect(getElement('.topbar__folder-name', folder).textContent).toBe(FOLDER_NAME);
    expect(tipOf(folder)).toBe(FOLDER_PATH);
  });

  it('names the open book after the folder, then holds the button of its details, and the repository\'s bar after both', async () => {
    mount();
    const trail = getElement('.topbar__trail');
    expect(getElement('.topbar__folder').nextElementSibling).toBe(trail);

    expect([...trail.children].map((child) => child.classList[0]))
      .toEqual(['topbar__separator', 'book-switcher', 'topbar__details']);

    expect(trail.nextElementSibling).toBe(getElement('.topbar .repository-bar'));
    await waitFor(() => expect(getElement('.book-switcher__title').textContent).toBe(BOOK_TITLE));
  });

  it('holds the bar of the open book\'s repository', async () => {
    mount();
    await waitFor(() => expect(getElement('.topbar .repository-bar')).toBeVisible());
  });

  describe('the bell of the messages from repositories', () => {
    const bell = () => getElement('.topbar__messages');

    it('is not there while there are no messages to read', async () => {
      mount({ [MESSAGES]: served() });
      await waitFor(() => expect(getElement('.topbar .repository-bar')).toBeVisible());
      expect(bell()).not.toBeVisible();
    });

    it('is not there when no repository answers', async () => {
      mount({ [MESSAGES]: new Error('offline') });
      await waitFor(() => expect(getElement('.topbar .repository-bar')).toBeVisible());
      expect(bell()).not.toBeVisible();
    });

    it('is there once there are messages, after the repository\'s bar, with a dot and a count for the unseen ones', async () => {
      mount({ [MESSAGES]: served(message('a'), message('b', { seen: true })), [SEEN]: ok({}) });
      await waitFor(() => expect(bell()).toBeVisible());
      expect(getElement('.topbar .repository-bar').nextElementSibling).toBe(bell());
      expect(getElement('.messages-bell__dot', bell())).toBeVisible();
      expect(tipOf(bell())).toContain(tc(1, 'repositoryMessagesUnseen', { count: 1 }));
    });

    it('is there with messages that are all seen, without a dot, so that they can be read again', async () => {
      mount({ [MESSAGES]: served(message('a', { seen: true })) });
      await waitFor(() => expect(bell()).toBeVisible());
      expect(getElement('.messages-bell__dot', bell())).not.toBeVisible();
      expect(tipOf(bell())).toBe(t('repositoryMessagesTitle'));
    });

    it('opens the dialog, and keeps the focus where it was while pressed', async () => {
      const { user } = mount({ [MESSAGES]: served(message('a')), [SEEN]: ok({}) });
      await waitFor(() => expect(bell()).toBeVisible());
      expect(fireEvent.mouseDown(bell())).toBe(false);
      await user.click(bell());
      expect(getElement('.dialog.repository-messages')).toBeInTheDocument();
    });
  });

  it('the back button says where it goes, keeps the focus where it was and takes the reviewer back', async () => {
    const { http, user } = mount();
    expect(tipOf(back())).toBe(t('backTitle'));
    expect(back()).toHaveAccessibleName(t('back'));
    expect(fireEvent.mouseDown(back())).toBe(false);
    await waitFor(() => expect(getElement('.review-probe__book').textContent).toBe(BOOK_A_OPEN));
    // WHY: opening a book asks the repository after the book is shown; the close must come last.
    await waitFor(() => expect(http.calls.map((call) => call.path)).toContain(SYNC_CHECK));
    await user.click(back());
    await waitFor(() => expect(http.calls.at(-1)?.path).toBe('/api/close'));
  });

  it('the back button waits while an action holds the transcript', async () => {
    mount();
    press('lock');
    await waitFor(() => expect(back()).toBeDisabled());
  });
});
