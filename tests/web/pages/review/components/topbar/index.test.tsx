import { fireEvent, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { EditingProvider } from '@contexts/editing';
import { SyncProvider } from '@contexts/sync';
import Topbar from '@pages/review/components/topbar';
import { appState, reviewingAppState } from '../../../../support/app-state';
import { entry, payload } from '../../../../support/books';
import { getElement } from '../../../../support/elements';
import fakeHttp, { ok } from '../../../../support/fake-http';
import { BOOK_A_OPEN } from '../../../../support/mount-review';
import renderApp from '../../../../support/render-app';
import { ReviewProbe, ReviewProviders, press } from '../../../../support/review-probe';
import { linked } from '../../../../support/sync-views';
import tipOf from '../../../../support/tips';
import { t } from '../../../../support/words';

const FOLDER_PATH = '/books/1946';
const FOLDER_NAME = '1946';
const SYNC_CHECK = '/api/books/a/sync/check';

const mount = () => {
  const http = fakeHttp({
    'GET /api/books': ok([entry('a')]),
    'GET /api/books/a': ok(payload()),
    'PUT /api/position': ok({}),
    'POST /api/close': ok(appState()),
    'GET /api/books/a/sync': ok(linked()),
  });

  const ui = (
    <ReviewProviders>
      <EditingProvider>
        <SyncProvider>
          <Topbar />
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

  it('holds the bar of the open book\'s repository', async () => {
    mount();
    await waitFor(() => expect(getElement('.topbar .repository-bar')).toBeVisible());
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
