import { screen, waitFor, within } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Theme from '@domain/app';
import type { AppState } from '@typings/app';
import { Screen } from '@app';
import { appState } from '../../../../support/app-state';
import fakeHttp, { ok } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';

const LIST = 'GET /api/repositories';
const SAVE = 'PUT /api/settings';

const show = (language = 'en') => {
  const http = fakeHttp({
    [LIST]: ok({ repositories: [] }),
    [SAVE]: (body) => ok(appState({ theme: Theme.Dark, ...body as Partial<AppState> })),
  });

  const view = renderApp(<Screen />, { http, state: appState({ theme: Theme.Dark }), language });

  return { ...view, http };
};

const open = async (language = 'en') => {
  const view = show(language);
  await view.user.click(screen.getByRole('button', { name: language === 'en' ? 'Settings' : 'Налаштування' }));

  return view;
};

const dialog = () => screen.getByRole('dialog', { name: /Settings|Налаштування/ });

const saved = (http: { calls: readonly { path: string; body: unknown }[] }) => (
  http.calls.filter((call) => call.path === '/api/settings').map((call) => call.body)
);

describe('the settings dialog', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  it('opens from the gear on the home page and is not there before', async () => {
    const { user } = show();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(dialog()).toBeInTheDocument();
  });

  it('opens with the theme choice focused and the current theme chosen', async () => {
    await open();
    const theme = screen.getByLabelText('Theme');
    expect(theme).toHaveFocus();
    expect(theme).toHaveValue(Theme.Dark);
  });

  it('offers the system, light and dark themes', async () => {
    await open();
    const options = within(screen.getByLabelText('Theme')).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['System', 'Light', 'Dark']);
  });

  it('applies a chosen theme to the whole page at once and saves it', async () => {
    const { user, http } = await open();
    await user.selectOptions(screen.getByLabelText('Theme'), 'Light');
    expect(document.documentElement.dataset.theme).toBe('light');
    await waitFor(() => expect(saved(http)).toEqual([{ theme: 'light' }]));
  });

  it('applies a chosen language at once, including the dialog itself, and saves it', async () => {
    const { user, http } = await open();
    await user.selectOptions(screen.getByLabelText('Interface language'), 'Українська');
    expect(await screen.findByRole('dialog', { name: 'Налаштування' })).toBeInTheDocument();
    expect(within(dialog()).getByRole('button', { name: 'Закрити' })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('uk');
    await waitFor(() => expect(saved(http)).toEqual([{ language: 'uk' }]));
  });

  it('shows the language the interface is in', async () => {
    await open('uk');
    expect(screen.getByLabelText('Мова інтерфейсу')).toHaveValue('uk');
  });

  it('closes with Close, and the focus goes back to the gear', async () => {
    const { user } = await open();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus();
  });

  it('closes with Escape, and the focus goes back to the gear', async () => {
    const { user } = await open();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Settings' })).toHaveFocus();
  });

  it('reads the repositories each time it opens', async () => {
    const { user, http } = await open();
    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    const reads = http.calls.filter((call) => call.method === 'GET' && call.path === '/api/repositories');
    expect(reads).toHaveLength(2);
  });

  it('keeps a chosen theme applied when the server refuses to save it', async () => {
    const http = fakeHttp({
      [LIST]: ok({ repositories: [] }), [SAVE]: { status: 422, payload: { error: 'No' } },
    });

    const { user } = renderApp(<Screen />, { http, state: appState() });
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.selectOptions(screen.getByLabelText('Theme'), 'Dark');
    await waitFor(() => expect(saved(http)).toHaveLength(1));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByLabelText('Theme')).toHaveValue('dark');
  });

  it('keeps a chosen language applied when the server does not answer the save', async () => {
    const http = fakeHttp({ [LIST]: ok({ repositories: [] }), [SAVE]: new Error('down') });
    const { user } = renderApp(<Screen />, { http, state: appState() });
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.selectOptions(screen.getByLabelText('Interface language'), 'Українська');
    await waitFor(() => expect(saved(http)).toHaveLength(1));
    expect(screen.getByRole('dialog', { name: 'Налаштування' })).toBeInTheDocument();
  });
});
