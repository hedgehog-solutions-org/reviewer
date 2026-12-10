import { fireEvent, screen, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { EditingProvider } from '@contexts/editing';
import { SyncProvider } from '@contexts/sync';
import Topbar from '@pages/review/components/topbar';
import { appState, reviewingAppState } from '../../../../support/app-state';
import { entry, payload } from '../../../../support/books';
import fakeHttp, { ok } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import { ReviewProbe, ReviewProviders, press } from '../../../../support/review-probe';
import { linked } from '../../../../support/sync-views';
import tipOf from '../../../../support/tips';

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

  return { http, ...renderApp(ui, { http, state: reviewingAppState({ folder: '/books/1946', name: '1946' }) }) };
};

const back = () => screen.getByRole('button', { name: '← Folders' });

describe('the top bar', () => {
  it('names the open folder, with its path as its tip', () => {
    mount();
    expect(tipOf(screen.getByText('1946').closest('.topbar__folder'))).toBe('/books/1946');
  });

  it('sets the folder apart from the app\'s name by a dot, with a folder icon before its name', () => {
    const { container } = mount();
    const name = container.querySelector('.topbar__name');
    const dot = container.querySelector('.topbar__dot');
    const folder = container.querySelector('.topbar__folder');

    expect(name?.nextElementSibling).toBe(dot);
    expect(dot).toHaveTextContent('·');
    expect(dot?.nextElementSibling).toBe(folder);
    expect(folder?.firstElementChild?.tagName).toBe('svg');
    expect(folder).toHaveTextContent('1946');
  });

  it('holds the bar of the open book\'s repository', async () => {
    const { container } = mount();
    await waitFor(() => expect(container.querySelector('.topbar .repository-bar')).toBeVisible());
  });

  it('the back button takes the reviewer back to the folders', async () => {
    const { http, user } = mount();
    await screen.findByText('book: a at 0');
    await user.click(back());
    await waitFor(() => expect(http.calls.at(-1)?.path).toBe('/api/close'));
  });

  it('the back button says where it goes', () => {
    mount();
    expect(tipOf(back())).toBe('Back to the list of folders');
  });

  it('pressing the back button leaves the focus where it was', () => {
    mount();
    expect(fireEvent.mouseDown(back())).toBe(false);
  });

  it('the back button waits while an action holds the transcript', async () => {
    mount();
    press('lock');
    await waitFor(() => expect(back()).toBeDisabled());
  });
});
