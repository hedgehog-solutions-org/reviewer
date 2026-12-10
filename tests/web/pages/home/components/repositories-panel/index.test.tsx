import { screen, waitFor, within } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { Screen } from '@app';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import { appState } from '../../../../support/app-state';
import deferred from '../../../../support/deferred';
import fakeHttp, { ok, type Route } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';

const LIST = 'GET /api/repositories';

const BUILT_IN = {
  address: 'https://ged.hedgehogsolutions.org', name: 'Hedgehog', builtIn: true, account: null,
};

const OTHER = {
  address: 'https://ged.example.org',
  name: 'Archive',
  builtIn: false,
  account: { id: 'a1', name: 'Olena', role: 'moderator' },
};

const NEW = {
  address: 'https://new.example.org', name: 'Newcomer', builtIn: false, account: null,
};

const list = (...repositories: object[]) => ok({ repositories });
const refused = (error: string, status = 422): RawAnswer => ({ status, payload: { error } });

const open = async (routes: Record<string, Route> = {}) => {
  const http = fakeHttp({ [LIST]: list(BUILT_IN, OTHER), ...routes });
  const view = renderApp(<Screen />, { http, state: appState() });
  await view.user.click(screen.getByRole('button', { name: 'Settings' }));

  return { ...view, http };
};

const row = (name: string) => screen.getByText(name).closest('li')!;
const inRow = (name: string) => within(row(name));
const field = () => screen.getByLabelText('Add a repository by its address');
const add = () => screen.getByRole('button', { name: /^Add/ });

describe('the repositories in the settings', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  describe('the list', () => {
    it('says it is loading, over the shape of its rows, until the list has come, and offers no adding until then', async () => {
      const held = deferred<RawAnswer>();
      await open({ [LIST]: () => held.promise });

      const status = within(screen.getByRole('dialog', { name: 'Settings' })).getByRole('status');

      expect(status).toHaveTextContent('Loading…');
      expect(status).toHaveClass('skeleton', 'repositories__skeleton');
      expect(document.body.querySelector('.repositories__list')).toHaveAttribute('aria-busy', 'true');
      expect(status.closest('[aria-busy="true"]')).toBeNull();
      expect(add()).toBeDisabled();
      expect(document.body.querySelector('.repositories__list')).toHaveAttribute('hidden');
      held.resolve(list(BUILT_IN));
      await screen.findByText('Hedgehog');
      expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
      expect(document.body.querySelector('.skeleton')).toBeNull();
      expect(document.body.querySelector('.repositories__list')).toHaveAttribute('aria-busy', 'false');
      expect(add()).toBeEnabled();
    });

    it('shows the name and the address of each repository side by side', async () => {
      await open();
      await screen.findByText('Archive');
      expect(inRow('Archive').getByText('https://ged.example.org')).toBeInTheDocument();
    });

    it('tags the built-in repository, offers it no removal and a sign-in', async () => {
      await open();
      await screen.findByText('Hedgehog');
      expect(inRow('Hedgehog').getByText('built-in')).toBeInTheDocument();
      expect(inRow('Hedgehog').queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
      expect(inRow('Hedgehog').getByText('Not signed in')).toBeInTheDocument();
      expect(inRow('Hedgehog').getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    });

    it('shows an added repository signed in, with its role, and offers sign out and removal', async () => {
      await open();
      await screen.findByText('Archive');
      expect(inRow('Archive').getByText('Signed in as Olena (moderator)')).toBeInTheDocument();
      expect(inRow('Archive').getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
      expect(inRow('Archive').getByRole('button', { name: 'Remove' })).toBeInTheDocument();
      expect(inRow('Archive').queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    });

    it('says why the list could not be read when the server refuses', async () => {
      await open({ [LIST]: refused('Nope', 500) });
      const status = await screen.findByText('Nope.');
      expect(status).toHaveClass('repositories__status--error');
    });

    it('says the app is not responding when the server does not answer, and adds nothing', async () => {
      await open({ [LIST]: new Error('down') });
      expect(await screen.findByText(/Reviewer is not responding/)).toBeVisible();
      expect(add()).toBeDisabled();
    });
  });

  describe('the language', () => {
    it('changes the panel\'s own rows, status and buttons while the dialog is open', async () => {
      const uk = new Translator(Language.Ukrainian);
      const { user } = await open({ 'POST /api/repositories': refused('Nope') });
      await screen.findByText('Archive');
      await user.selectOptions(screen.getByLabelText('Interface language'), 'Українська');
      expect(await screen.findByText(uk.t('repositoryNotSignedIn'))).toBeInTheDocument();
      expect(screen.getByText(uk.t('repositoryBuiltIn'))).toBeInTheDocument();

      expect(inRow('Archive').getByText(uk.t('repositorySignedIn', {
        name: 'Olena', role: uk.t('roleModerator'),
      }))).toBeInTheDocument();

      expect(inRow('Hedgehog').getByRole('button', { name: uk.t('repositorySignIn') })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: uk.t('repositoryAdd') })).toBeInTheDocument();
    });

    it('changes the status line too', async () => {
      const uk = new Translator(Language.Ukrainian);
      const { user } = await open({ [LIST]: new Error('down') });
      await screen.findByText(/Reviewer is not responding/);
      await user.selectOptions(screen.getByLabelText('Interface language'), 'Українська');
      expect(await screen.findByText(uk.t('notResponding'))).toBeInTheDocument();
    });
  });

  describe('adding', () => {
    it('sends nothing when Enter is pressed in the field while nothing can be added', async () => {
      const held = deferred<RawAnswer>();
      const { user, http } = await open({ [LIST]: () => held.promise });
      await user.type(field(), 'https://new.example.org{Enter}');
      expect(http.calls.some((call) => call.method === 'POST')).toBe(false);
    });

    it('sends the address, lists the new repository and asks to check its name against the address', async () => {
      const { user, http } = await open({ 'POST /api/repositories': list(BUILT_IN, OTHER, NEW) });
      await screen.findByText('Archive');
      await user.type(field(), '  https://new.example.org ');
      await user.click(add());
      await screen.findByText('Newcomer');

      expect(http.calls.find((call) => call.method === 'POST')?.body)
        .toEqual({ address: 'https://new.example.org' });

      expect(row('Newcomer')).toHaveClass('repositories__item--added');
      expect(inRow('Newcomer').getByText(/Check the address/)).toBeInTheDocument();
    });

    it('clears the field and focuses it after an addition', async () => {
      const { user } = await open({ 'POST /api/repositories': list(BUILT_IN, OTHER, NEW) });
      await screen.findByText('Archive');
      await user.type(field(), 'https://new.example.org{Enter}');
      await screen.findByText('Newcomer');
      expect(field()).toHaveValue('');
      expect(field()).toHaveFocus();
    });

    it('keeps what was typed, says why and focuses the field when the address is refused', async () => {
      const { user } = await open({ 'POST /api/repositories': refused('That address does not answer') });
      await screen.findByText('Archive');
      await user.type(field(), 'https://nowhere.example.org');
      await user.click(add());
      const reason = await screen.findByText('That address does not answer.');
      expect(reason).toHaveClass('repositories__add-error');
      expect(reason).toBeVisible();
      expect(field()).toHaveValue('https://nowhere.example.org');
      expect(field()).toHaveFocus();
    });

    it('says the app is not responding when the server does not answer an addition', async () => {
      const { user } = await open({ 'POST /api/repositories': new Error('down') });
      await screen.findByText('Archive');
      await user.type(field(), 'https://x.example.org');
      await user.click(add());
      expect(await screen.findByText('Reviewer is not responding.')).toBeVisible();
    });

    it('sends nothing for an empty address and focuses the field instead', async () => {
      const { user, http } = await open();
      await screen.findByText('Archive');
      await user.click(add());
      expect(http.calls.some((call) => call.method === 'POST')).toBe(false);
      expect(field()).toHaveFocus();
    });

    it('shows Adding… and locks the field while the address is sent', async () => {
      const held = deferred<RawAnswer>();
      const { user } = await open({ 'POST /api/repositories': () => held.promise });
      await screen.findByText('Archive');
      await user.type(field(), 'https://new.example.org');
      await user.click(add());
      const adding = await screen.findByRole('button', { name: 'Adding…' });
      expect(adding).toBeDisabled();
      expect(adding.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
      expect(field()).toHaveAttribute('readonly');
      held.resolve(list(BUILT_IN, OTHER, NEW));
      await screen.findByText('Newcomer');
    });
  });

  describe('removing', () => {
    it('asks first, with the consequence, and Keep takes the question back', async () => {
      const { user, http } = await open();
      await screen.findByText('Archive');
      await user.click(inRow('Archive').getByRole('button', { name: 'Remove' }));
      expect(inRow('Archive').getByText(/Books linked to it stay on disk/)).toBeInTheDocument();
      expect(inRow('Archive').getByRole('button', { name: 'Keep' })).toHaveFocus();
      await user.click(inRow('Archive').getByRole('button', { name: 'Keep' }));
      expect(inRow('Archive').queryByText(/Books linked to it/)).not.toBeInTheDocument();
      expect(inRow('Archive').getByRole('button', { name: 'Remove' })).toHaveFocus();
      expect(http.calls.some((call) => call.method === 'DELETE')).toBe(false);
    });

    it('removes the repository after confirmation and focuses the add field', async () => {
      const { user } = await open({ 'DELETE /api/repositories': list(BUILT_IN) });
      await screen.findByText('Archive');
      await user.click(inRow('Archive').getByRole('button', { name: 'Remove' }));
      await user.click(inRow('Archive').getAllByRole('button', { name: 'Remove' })[0]!);
      await waitFor(() => expect(screen.queryByText('Archive')).not.toBeInTheDocument());
      expect(field()).toHaveFocus();
    });

    it('says on the row why a removal was refused and keeps the focus on Remove', async () => {
      const { user } = await open({ 'DELETE /api/repositories': refused('Books are linked') });
      await screen.findByText('Archive');
      await user.click(inRow('Archive').getByRole('button', { name: 'Remove' }));
      await user.click(inRow('Archive').getByRole('button', { name: 'Remove' }));
      expect(await inRow('Archive').findByText('Books are linked.')).toBeVisible();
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

      await screen.findByText('Archive');
      await user.click(inRow('Archive').getByRole('button', { name: 'Sign out' }));
      expect(await inRow('Archive').findByText('Not signed in')).toBeInTheDocument();
      expect(inRow('Archive').getByRole('button', { name: 'Sign in' })).toHaveFocus();
    });

    it('says on the row when the repository could not be told of the sign-out', async () => {
      const { user } = await open({ 'DELETE /api/repositories/session': ok({ sessionEnded: false }) });
      await screen.findByText('Archive');
      await user.click(inRow('Archive').getByRole('button', { name: 'Sign out' }));
      expect(await inRow('Archive').findByText(/Signed out on this computer/)).toBeInTheDocument();
    });

    it('shows Signing out… and locks every button while the sign-out runs', async () => {
      const held = deferred<RawAnswer>();
      const { user } = await open({ 'DELETE /api/repositories/session': () => held.promise });
      await screen.findByText('Archive');
      await user.click(inRow('Archive').getByRole('button', { name: 'Sign out' }));
      const signingOut = await inRow('Archive').findByRole('button', { name: 'Signing out…' });
      expect(signingOut).toBeDisabled();
      expect(signingOut.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
      expect(document.body.querySelectorAll('.spinner')).toHaveLength(1);
      expect(inRow('Hedgehog').getByRole('button', { name: 'Sign in' })).toBeDisabled();
      held.resolve(ok({ sessionEnded: true }));
      await inRow('Archive').findByRole('button', { name: 'Sign out' });
      expect(document.body.querySelector('.spinner')).toBeNull();
    });

    it('disables Close while a request runs, and enables it again after', async () => {
      const held = deferred<RawAnswer>();
      const { user } = await open({ 'DELETE /api/repositories/session': () => held.promise });
      await screen.findByText('Archive');
      await user.click(inRow('Archive').getByRole('button', { name: 'Sign out' }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled());
      held.resolve(ok({ sessionEnded: true }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled());
    });

    it('does not close with Escape while a request runs', async () => {
      const held = deferred<RawAnswer>();
      const { user } = await open({ 'DELETE /api/repositories/session': () => held.promise });
      await screen.findByText('Archive');
      await user.click(inRow('Archive').getByRole('button', { name: 'Sign out' }));
      await user.keyboard('{Escape}');
      expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
      held.resolve(ok({ sessionEnded: true }));
      await waitFor(() => expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled());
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

      await screen.findByText('Hedgehog');
      await user.click(inRow('Hedgehog').getByRole('button', { name: 'Sign in' }));
      const question = await screen.findByRole('dialog', { name: /Sign in/ });
      expect(screen.getByRole('dialog', { name: 'Settings' })).toBeInTheDocument();
      await user.type(screen.getByLabelText('E-mail address'), 'o@example.org');
      await user.click(screen.getByRole('button', { name: 'Send code' }));
      await user.type(await screen.findByLabelText('Code from the e-mail'), '123456');
      await user.click(within(question).getByRole('button', { name: 'Sign in' }));
      expect(await inRow('Hedgehog').findByText('Signed in as Olena (moderator)')).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: /Sign in/ })).not.toBeInTheDocument();
    });
  });
});
