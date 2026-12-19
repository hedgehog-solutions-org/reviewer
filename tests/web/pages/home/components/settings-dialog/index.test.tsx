import { waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Theme from '@domain/app';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import type { AppState } from '@typings/app';
import { Screen } from '@app';
import { appState } from '../../../../support/app-state';
import { allElements, getElement, queryElement } from '../../../../support/elements';
import fakeHttp, { ok } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import { tu } from '../../../../support/ukrainian-words';
import { t } from '../../../../support/words';

const UKRAINIAN = Translator.dictionaries[Language.Ukrainian];
const LIST = 'GET /api/repositories';
const SAVE = 'PUT /api/settings';
const NOT_AN_ANSWER = 'down';
const REFUSAL = 'No';

const show = (language = 'en') => {
  const http = fakeHttp({
    [LIST]: ok({ repositories: [] }),
    [SAVE]: (body) => ok(appState({ theme: Theme.Dark, ...body as Partial<AppState> })),
  });

  const view = renderApp(<Screen />, { http, state: appState({ theme: Theme.Dark }), language });

  return { ...view, http };
};

const gear = () => getElement('.home-foot__settings');

const open = async (language = 'en') => {
  const view = show(language);
  await view.user.click(gear());

  return view;
};

const dialog = () => getElement('.dialog.settings');
const theme = () => getElement<HTMLSelectElement>('.settings__select--theme');
const language = () => getElement<HTMLSelectElement>('.settings__select--language');
const closeButton = () => getElement('.settings__close');
const tab = (section: string) => getElement(`.settings__tab--${section}`);
const nameField = () => getElement<HTMLInputElement>('.identity__input--name');
const emailField = () => getElement<HTMLInputElement>('.identity__input--email');
const IDENTITY = { name: 'Olena', email: 'olena@example.org' };

const saved = (http: { calls: readonly { path: string; body: unknown }[] }) => (
  http.calls.filter((call) => call.path === '/api/settings').map((call) => call.body)
);

describe('<SettingsDialog>', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  it('opens from the gear on the home page on its general section, that section’s tab focused, with the current theme chosen among the system, light and dark themes', async () => {
    const { user } = show();
    expect(queryElement('.dialog')).toBeNull();
    await user.click(gear());
    expect(dialog()).toHaveAccessibleName(t('settings'));
    expect(gear()).toHaveAccessibleName(t('settings'));
    expect(theme()).toHaveAccessibleName(t('theme'));
    expect(language()).toHaveAccessibleName(t('settingsInterfaceLanguage'));
    expect(closeButton()).toHaveAccessibleName(t('close'));
    expect(tab('general')).toHaveFocus();
    expect(tab('general')).toHaveAttribute('aria-selected', 'true');
    expect(theme()).toHaveValue(Theme.Dark);

    expect(allElements('option', theme()).map((option) => option.textContent))
      .toEqual([t('themeSystem'), t('themeLight'), t('themeDark')]);
  });

  it('applies a chosen theme to the whole page at once and saves it', async () => {
    const { user, http } = await open();
    await user.selectOptions(theme(), Theme.Light);
    expect(document.documentElement.dataset.theme).toBe('light');
    await waitFor(() => expect(saved(http)).toEqual([{ theme: 'light' }]));
  });

  it('applies a chosen language at once, including the dialog itself, and saves it', async () => {
    const { user, http } = await open();
    await user.selectOptions(language(), Language.Ukrainian);
    await waitFor(() => expect(getElement('.dialog__title', dialog()).textContent).toBe(UKRAINIAN.settings));
    expect(closeButton().textContent).toBe(UKRAINIAN.close);
    expect(dialog()).toHaveAccessibleName(tu('settings'));
    expect(closeButton()).toHaveAccessibleName(tu('close'));
    expect(language()).toHaveAccessibleName(tu('settingsInterfaceLanguage'));
    expect(document.documentElement.lang).toBe('uk');
    await waitFor(() => expect(saved(http)).toEqual([{ language: 'uk' }]));
  });

  it('shows the language the interface is in', async () => {
    await open(Language.Ukrainian);
    expect(language()).toHaveValue(Language.Ukrainian);
  });

  describe('its sections', () => {
    it('shows one section at a time: the look of the app, or what working with others needs', async () => {
      const { user } = await open();
      expect(queryElement('.identity')).toBeNull();
      expect(queryElement('.repositories')).toBeNull();
      await user.click(tab('collaboration'));
      expect(tab('collaboration')).toHaveAttribute('aria-selected', 'true');
      expect(tab('general')).toHaveAttribute('aria-selected', 'false');
      expect(queryElement('.settings__select--theme')).toBeNull();
      expect(getElement('.identity')).toBeVisible();
      expect(getElement('.repositories')).toBeVisible();
      expect(getElement('.settings__body')).toHaveAttribute('aria-labelledby', tab('collaboration').id);
    });
  });

  describe('the person’s own name and e-mail address', () => {
    const openWith = async (identity = IDENTITY) => {
      const http = fakeHttp({
        [LIST]: ok({ repositories: [] }),
        [SAVE]: (body) => ok(appState(body as Partial<AppState>)),
      });

      const view = renderApp(<Screen />, { http, state: appState({ identity }) });
      await view.user.click(gear());
      await view.user.click(tab('collaboration'));

      return { ...view, http };
    };

    it('shows what was given before', async () => {
      await openWith();
      expect(nameField()).toHaveValue(IDENTITY.name);
      expect(emailField()).toHaveValue(IDENTITY.email);
    });

    it('saves both, trimmed, once a field is left changed, and nothing when it is left as it was', async () => {
      const { user, http } = await openWith({ name: '', email: '' });
      await user.click(nameField());
      await user.tab();
      expect(saved(http)).toEqual([]);
      await user.type(nameField(), ` ${IDENTITY.name} `);
      await user.type(emailField(), IDENTITY.email);
      await user.tab();

      await waitFor(() => expect(saved(http)).toEqual([
        { identity: { name: IDENTITY.name, email: '' } },
        { identity: IDENTITY },
      ]));
    });

    it('keeps what was typed when the section is left and shown again', async () => {
      const { user } = await openWith({ name: '', email: '' });
      await user.type(nameField(), IDENTITY.name);
      await user.click(tab('general'));
      await user.click(tab('collaboration'));
      expect(nameField()).toHaveValue(IDENTITY.name);
    });

    it('does not save what cannot be an e-mail address, and marks the field', async () => {
      const { user, http } = await openWith({ name: '', email: '' });
      await user.type(emailField(), 'not an address');
      await user.tab();
      expect(emailField()).toHaveAttribute('aria-invalid', 'true');
      expect(getElement('.identity__hint')).toHaveClass('identity__hint--error');
      expect(saved(http)).toEqual([]);
      await user.clear(emailField());
      expect(emailField()).toHaveAttribute('aria-invalid', 'false');
    });
  });

  it('closes with Close, and the focus goes back to the gear', async () => {
    const { user } = await open();
    await user.click(closeButton());
    expect(queryElement('.dialog')).toBeNull();
    expect(gear()).toHaveFocus();
  });

  it('closes with Escape, and the focus goes back to the gear', async () => {
    const { user } = await open();
    await user.keyboard('{Escape}');
    expect(queryElement('.dialog')).toBeNull();
    expect(gear()).toHaveFocus();
  });

  it('reads the repositories each time it opens', async () => {
    const { user, http } = await open();
    await user.click(closeButton());
    await user.click(gear());
    const reads = http.calls.filter((call) => call.method === 'GET' && call.path === '/api/repositories');
    expect(reads).toHaveLength(2);
  });

  it('keeps a chosen theme applied when the server refuses to save it', async () => {
    const http = fakeHttp({
      [LIST]: ok({ repositories: [] }), [SAVE]: { status: 422, payload: { error: REFUSAL } },
    });

    const { user } = renderApp(<Screen />, { http, state: appState() });
    await user.click(gear());
    await user.selectOptions(theme(), Theme.Dark);
    await waitFor(() => expect(saved(http)).toHaveLength(1));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(theme()).toHaveValue('dark');
  });

  it('keeps a chosen language applied when the server does not answer the save', async () => {
    const http = fakeHttp({ [LIST]: ok({ repositories: [] }), [SAVE]: new Error(NOT_AN_ANSWER) });
    const { user } = renderApp(<Screen />, { http, state: appState() });
    await user.click(gear());
    await user.selectOptions(language(), Language.Ukrainian);
    await waitFor(() => expect(saved(http)).toHaveLength(1));
    expect(getElement('.dialog__title', dialog()).textContent).toBe(UKRAINIAN.settings);
  });
});
