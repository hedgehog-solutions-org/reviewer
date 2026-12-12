import { waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { Screen } from '@app';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import { appState } from '../../../../support/app-state';
import deferred from '../../../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import fakeHttp, { ok, type FakeHttp, type Route } from '../../../../support/fake-http';
import renderApp, { type RenderAppOptions } from '../../../../support/render-app';
import tipOf from '../../../../support/tips';
import { t } from '../../../../support/words';

const LIST = 'GET /api/repositories';

const BUILT_IN = {
  address: 'https://ged.hedgehogsolutions.org', name: 'Hedgehog', builtIn: true, account: null, protocol: '1.0',
};

const OTHER = {
  address: 'https://ged.example.org',
  name: 'Archive',
  builtIn: false,
  account: { id: 'a1', name: 'Olena', role: 'moderator' },
  protocol: '1.1',
};

const NEW = {
  address: 'https://new.example.org', name: 'Newcomer', builtIn: false, account: null, protocol: '1.1',
};

const SIGNED_IN_AS = { name: 'Olena', role: t('roleModerator') };
const TYPED_ADDRESS = '  https://new.example.org ';
const UNREACHABLE_ADDRESS = 'https://nowhere.example.org';
const EMAIL = 'o@example.org';
const CODE = '123456';
const NOT_AN_ANSWER = 'down';
const LIST_REFUSAL = 'Nope';
const LIST_REFUSAL_SENTENCE = 'Nope.';
const ADD_REFUSAL = 'That address does not answer';
const ADD_REFUSAL_SENTENCE = 'That address does not answer.';
const REMOVAL_REFUSAL = 'Books are linked';
const REMOVAL_REFUSAL_SENTENCE = 'Books are linked.';

const list = (...repositories: object[]) => ok({ repositories });
const refused = (error: string, status = 422): RawAnswer => ({ status, payload: { error } });

const open = async (
  routes: Record<string, Route> = {},
  desktop: RenderAppOptions['desktop'] = {},
) => {
  const http = fakeHttp({ [LIST]: list(BUILT_IN, OTHER), ...routes });
  const view = renderApp(<Screen />, { http, state: appState(), desktop });
  await view.user.click(getElement('.home-foot__settings'));

  return { ...view, http };
};

const rowSelector = (repository: { address: string }) => (
  `.repositories__item[data-address="${repository.address}"]`
);

const row = (repository: { address: string }) => getElement(rowSelector(repository));
const rowReady = (repository: { address: string }) => findElement(rowSelector(repository));

const inRow = (repository: { address: string }, selector: string) => (
  getElement(selector, row(repository))
);

const inRowIfAny = (repository: { address: string }, selector: string) => (
  queryElement(selector, row(repository))
);

const field = () => getElement<HTMLInputElement>('.repositories__input');
const add = () => getElement<HTMLButtonElement>('.repositories__add-button');
const status = () => getElement('.repositories__status--error');
const addError = () => getElement('.repositories__add-error');
const language = () => getElement<HTMLSelectElement>('.settings__select--language');
const listElement = () => getElement('.repositories__list');
const posted = (http: FakeHttp) => http.calls.some((call) => call.method === 'POST');

describe('<RepositoriesPanel>', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  describe('the list', () => {
    it('says it is loading, over the shape of its rows, until the list has come, and offers no adding until then', async () => {
      const held = deferred<RawAnswer>();
      await open({ [LIST]: () => held.promise });

      const loading = getElement('.repositories__skeleton', getElement('.dialog.settings'));

      expect(loading).toHaveAttribute('role', 'status');
      expect(getElement('.skeleton__label', loading).textContent).toBe(t('repositoriesLoading'));
      expect(loading).toHaveClass('skeleton');
      expect(listElement()).toHaveAttribute('aria-busy', 'true');
      expect(loading.closest('[aria-busy="true"]')).toBeNull();
      expect(add()).toBeDisabled();
      expect(listElement()).toHaveAttribute('hidden');
      held.resolve(list(BUILT_IN));
      await rowReady(BUILT_IN);
      expect(queryElement('.skeleton')).toBeNull();
      expect(listElement()).toHaveAttribute('aria-busy', 'false');
      expect(add()).toBeEnabled();
    });

    it('lists the built-in repository tagged, with a sign-in and no removal, and an added one signed in, with its role, a sign-out and a removal', async () => {
      await open();
      await rowReady(OTHER);

      expect(inRow(BUILT_IN, '.repositories__name').textContent).toBe(BUILT_IN.name);
      expect(inRow(BUILT_IN, '.repositories__address').textContent).toBe(BUILT_IN.address);
      expect(inRow(BUILT_IN, '.repositories__tag').textContent).toBe(t('repositoryBuiltIn'));
      expect(inRowIfAny(BUILT_IN, '.repositories__button--remove')).toBeNull();
      expect(inRow(BUILT_IN, '.repositories__who').textContent).toBe(t('repositoryNotSignedIn'));
      expect(inRow(BUILT_IN, '.repositories__button--sign-in')).toHaveAccessibleName(t('repositorySignIn'));

      expect(inRow(OTHER, '.repositories__name').textContent).toBe(OTHER.name);
      expect(inRow(OTHER, '.repositories__address').textContent).toBe(OTHER.address);
      expect(inRowIfAny(OTHER, '.repositories__tag')).toBeNull();
      expect(inRow(OTHER, '.repositories__who').textContent).toBe(t('repositorySignedIn', SIGNED_IN_AS));
      expect(inRow(OTHER, '.repositories__button--sign-out')).toHaveAccessibleName(t('repositorySignOut'));
      expect(inRow(OTHER, '.repositories__button--remove')).toHaveAccessibleName(t('repositoryRemove'));
      expect(field()).toHaveAccessibleName(t('repositoryAddAddress'));
      expect(add()).toHaveAccessibleName(t('repositoryAdd'));
      expect(inRowIfAny(OTHER, '.repositories__button--sign-in')).toBeNull();
    });

    it('a repository of 1.1 has a link to its rules, which opens them in the browser; one of 1.0 has none', async () => {
      const openUrl = vi.fn(async () => {});
      const { user } = await open({}, { open_url: openUrl });
      await rowReady(OTHER);
      const link = inRow(OTHER, '.repositories__rules');

      expect(link).toHaveTextContent(t('repositoryRules'));
      expect(tipOf(link)).toBe(t('repositoryRulesTitle'));
      expect(inRowIfAny(BUILT_IN, '.repositories__rules')).toBeNull();
      await user.click(link);
      expect(openUrl).toHaveBeenCalledWith(`${OTHER.address}/v1/rules`);
    });

    it('a repository whose protocol is not known yet has no link to rules', async () => {
      await open({ [LIST]: list({ ...BUILT_IN, protocol: null }, OTHER) });
      await rowReady(OTHER);
      expect(inRowIfAny(BUILT_IN, '.repositories__rules')).toBeNull();
    });

    it('says why the list could not be read when the server refuses', async () => {
      await open({ [LIST]: refused(LIST_REFUSAL, 500) });
      await waitFor(() => expect(status().textContent).toBe(LIST_REFUSAL_SENTENCE));
    });

    it('says the app is not responding when the server does not answer, and adds nothing', async () => {
      await open({ [LIST]: new Error(NOT_AN_ANSWER) });
      await waitFor(() => expect(status().textContent).toBe(t('notResponding')));
      expect(status()).toBeVisible();
      expect(add()).toBeDisabled();
    });
  });

  describe('the language', () => {
    it('changes the panel\'s own rows, status and buttons while the dialog is open', async () => {
      const uk = new Translator(Language.Ukrainian);
      const { user } = await open({ 'POST /api/repositories': refused(LIST_REFUSAL) });
      await rowReady(OTHER);
      await user.selectOptions(language(), Language.Ukrainian);

      await waitFor(() => expect(inRow(BUILT_IN, '.repositories__who').textContent)
        .toBe(uk.t('repositoryNotSignedIn')));

      expect(inRow(BUILT_IN, '.repositories__tag').textContent).toBe(uk.t('repositoryBuiltIn'));

      expect(inRow(OTHER, '.repositories__who').textContent).toBe(uk.t('repositorySignedIn', {
        name: 'Olena', role: uk.t('roleModerator'),
      }));

      expect(inRow(BUILT_IN, '.repositories__button--sign-in').textContent)
        .toBe(uk.t('repositorySignIn'));

      expect(add().textContent).toBe(uk.t('repositoryAdd'));
    });

    it('changes the status line too', async () => {
      const uk = new Translator(Language.Ukrainian);
      const { user } = await open({ [LIST]: new Error(NOT_AN_ANSWER) });
      await waitFor(() => expect(status().textContent).toBe(t('notResponding')));
      await user.selectOptions(language(), Language.Ukrainian);
      await waitFor(() => expect(status().textContent).toBe(uk.t('notResponding')));
    });
  });

  describe('adding', () => {
    it('sends nothing when Enter is pressed in the field while nothing can be added', async () => {
      const held = deferred<RawAnswer>();
      const { user, http } = await open({ [LIST]: () => held.promise });
      await user.type(field(), `${NEW.address}{Enter}`);
      expect(posted(http)).toBe(false);
    });

    it('sends the address, lists the new repository and asks to check its name against the address', async () => {
      const { user, http } = await open({ 'POST /api/repositories': list(BUILT_IN, OTHER, NEW) });
      await rowReady(OTHER);
      await user.type(field(), TYPED_ADDRESS);
      await user.click(add());
      await rowReady(NEW);

      expect(http.calls.find((call) => call.method === 'POST')?.body)
        .toEqual({ address: NEW.address });

      expect(row(NEW)).toHaveClass('repositories__item--added');
      expect(inRow(NEW, '.repositories__check').textContent).toBe(t('repositoryAddedCheck'));
    });

    it('clears the field and focuses it after an addition', async () => {
      const { user } = await open({ 'POST /api/repositories': list(BUILT_IN, OTHER, NEW) });
      await rowReady(OTHER);
      await user.type(field(), `${NEW.address}{Enter}`);
      await rowReady(NEW);
      expect(field()).toHaveValue('');
      expect(field()).toHaveFocus();
    });

    it('keeps what was typed, says why and focuses the field when the address is refused', async () => {
      const { user } = await open({ 'POST /api/repositories': refused(ADD_REFUSAL) });
      await rowReady(OTHER);
      await user.type(field(), UNREACHABLE_ADDRESS);
      await user.click(add());
      await waitFor(() => expect(addError().textContent).toBe(ADD_REFUSAL_SENTENCE));
      expect(addError()).toBeVisible();
      expect(field()).toHaveValue(UNREACHABLE_ADDRESS);
      expect(field()).toHaveFocus();
    });

    it('says the app is not responding when the server does not answer an addition', async () => {
      const { user } = await open({ 'POST /api/repositories': new Error(NOT_AN_ANSWER) });
      await rowReady(OTHER);
      await user.type(field(), NEW.address);
      await user.click(add());
      await waitFor(() => expect(addError().textContent).toBe(`${t('notRespondingShort')}.`));
      expect(addError()).toBeVisible();
    });

    it('sends nothing for an empty address and focuses the field instead', async () => {
      const { user, http } = await open();
      await rowReady(OTHER);
      await user.click(add());
      expect(posted(http)).toBe(false);
      expect(field()).toHaveFocus();
    });

    it('shows that it is adding and locks the field while the address is sent', async () => {
      const held = deferred<RawAnswer>();
      const { user } = await open({ 'POST /api/repositories': () => held.promise });
      await rowReady(OTHER);
      await user.type(field(), NEW.address);
      await user.click(add());
      await waitFor(() => expect(add().textContent).toBe(t('repositoryAdding')));
      expect(add()).toBeDisabled();
      expect(getElement('.spinner', add())).toHaveAttribute('aria-hidden', 'true');
      expect(field()).toHaveAttribute('readonly');
      held.resolve(list(BUILT_IN, OTHER, NEW));
      await rowReady(NEW);
    });
  });

  describe('removing', () => {
    it('asks first, with the consequence, and Keep takes the question back', async () => {
      const { user, http } = await open();
      await rowReady(OTHER);
      await user.click(inRow(OTHER, '.repositories__button--remove'));
      expect(inRow(OTHER, '.repositories__question').textContent).toBe(t('repositoryRemoveConfirm'));
      expect(inRow(OTHER, '.repositories__button--keep')).toHaveFocus();
      expect(inRow(OTHER, '.repositories__button--keep')).toHaveAccessibleName(t('repositoryKeep'));
      expect(inRow(OTHER, '.repositories__button--confirm-remove')).toHaveAccessibleName(t('repositoryRemove'));
      await user.click(inRow(OTHER, '.repositories__button--keep'));
      expect(inRowIfAny(OTHER, '.repositories__question')).toBeNull();
      expect(inRow(OTHER, '.repositories__button--remove')).toHaveFocus();
      expect(http.calls.some((call) => call.method === 'DELETE')).toBe(false);
    });

    it('removes the repository after confirmation and focuses the add field', async () => {
      const { user } = await open({ 'DELETE /api/repositories': list(BUILT_IN) });
      await rowReady(OTHER);
      await user.click(inRow(OTHER, '.repositories__button--remove'));
      await user.click(inRow(OTHER, '.repositories__button--confirm-remove'));
      await waitFor(() => expect(queryElement(rowSelector(OTHER))).toBeNull());
      expect(field()).toHaveFocus();
    });

    it('says on the row why a removal was refused and keeps the focus on Remove', async () => {
      const { user } = await open({ 'DELETE /api/repositories': refused(REMOVAL_REFUSAL) });
      await rowReady(OTHER);
      await user.click(inRow(OTHER, '.repositories__button--remove'));
      await user.click(inRow(OTHER, '.repositories__button--confirm-remove'));

      await waitFor(() => expect(inRow(OTHER, '.repositories__error').textContent)
        .toBe(REMOVAL_REFUSAL_SENTENCE));

      expect(inRow(OTHER, '.repositories__error')).toBeVisible();
    });
  });

  describe('signing in and out', () => {
    it('signs out, then shows the row as not signed in', async () => {
      let signedIn = true;

      const { user } = await open({
        [LIST]: () => list(BUILT_IN, { ...OTHER, account: signedIn ? OTHER.account : null }),
        'DELETE /api/repositories/session': () => {
          signedIn = false;

          return ok({ sessionEnded: true });
        },
      });

      await rowReady(OTHER);
      await user.click(inRow(OTHER, '.repositories__button--sign-out'));

      await waitFor(() => expect(inRow(OTHER, '.repositories__who').textContent)
        .toBe(t('repositoryNotSignedIn')));

      expect(inRow(OTHER, '.repositories__button--sign-in')).toHaveFocus();
    });

    it('says on the row when the repository could not be told of the sign-out', async () => {
      const { user } = await open({ 'DELETE /api/repositories/session': ok({ sessionEnded: false }) });
      await rowReady(OTHER);
      await user.click(inRow(OTHER, '.repositories__button--sign-out'));

      await waitFor(() => expect(inRow(OTHER, '.repositories__notice').textContent)
        .toBe(t('repositorySignedOutHere')));
    });

    it('shows that it is signing out and locks every button while the sign-out runs', async () => {
      const held = deferred<RawAnswer>();
      const { user } = await open({ 'DELETE /api/repositories/session': () => held.promise });
      await rowReady(OTHER);
      await user.click(inRow(OTHER, '.repositories__button--sign-out'));
      const signingOut = inRow(OTHER, '.repositories__button--sign-out');

      await waitFor(() => expect(signingOut.textContent).toBe(t('repositorySigningOut')));
      expect(signingOut).toBeDisabled();
      expect(getElement('.spinner', signingOut)).toHaveAttribute('aria-hidden', 'true');
      expect(allElements('.spinner')).toHaveLength(1);
      expect(inRow(BUILT_IN, '.repositories__button--sign-in')).toBeDisabled();
      held.resolve(ok({ sessionEnded: true }));
      await waitFor(() => expect(signingOut.textContent).toBe(t('repositorySignOut')));
      expect(queryElement('.spinner')).toBeNull();
    });

    it('disables Close while a request runs, and enables it again after', async () => {
      const held = deferred<RawAnswer>();
      const { user } = await open({ 'DELETE /api/repositories/session': () => held.promise });
      await rowReady(OTHER);
      await user.click(inRow(OTHER, '.repositories__button--sign-out'));
      await waitFor(() => expect(getElement('.settings__close')).toBeDisabled());
      held.resolve(ok({ sessionEnded: true }));
      await waitFor(() => expect(getElement('.settings__close')).toBeEnabled());
    });

    it('does not close with Escape while a request runs', async () => {
      const held = deferred<RawAnswer>();
      const { user } = await open({ 'DELETE /api/repositories/session': () => held.promise });
      await rowReady(OTHER);
      await user.click(inRow(OTHER, '.repositories__button--sign-out'));
      await user.keyboard('{Escape}');
      expect(getElement('.dialog.settings')).toBeInTheDocument();
      held.resolve(ok({ sessionEnded: true }));
      await waitFor(() => expect(getElement('.settings__close')).toBeEnabled());
    });

    it('opens the sign-in dialog over the settings and shows the row signed in after', async () => {
      let account: object | null = null;

      const { user } = await open({
        [LIST]: () => list({ ...BUILT_IN, account }),
        'POST /api/repositories/code': ok({}),
        'POST /api/repositories/session': () => {
          account = OTHER.account;

          return ok({ account: OTHER.account });
        },
      });

      await rowReady(BUILT_IN);
      await user.click(inRow(BUILT_IN, '.repositories__button--sign-in'));
      await findElement('.dialog.sign-in');
      expect(getElement('.dialog.settings')).toBeInTheDocument();
      await user.type(getElement('.sign-in__input--email'), EMAIL);
      await user.click(getElement('.sign-in__submit'));
      await user.type(await findElement('.sign-in__input--code'), CODE);
      await user.click(getElement('.sign-in__submit'));

      await waitFor(() => expect(inRow(BUILT_IN, '.repositories__who').textContent)
        .toBe(t('repositorySignedIn', SIGNED_IN_AS)));

      expect(queryElement('.dialog.sign-in')).toBeNull();
    });
  });
});
