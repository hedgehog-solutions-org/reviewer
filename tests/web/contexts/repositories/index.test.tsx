import { act, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import { RepositoriesProvider, useRepositories } from '@contexts/repositories';
import { appState } from '../../support/app-state';
import deferred from '../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../support/elements';
import fakeHttp, { ok, type Route } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import { t } from '../../support/words';

const NOT_RESPONDING = `${t('notRespondingShort')}.`;
const LIST = 'GET /api/repositories';
const ADD = 'POST /api/repositories';
const REMOVE = 'DELETE /api/repositories';
const SESSION = 'DELETE /api/repositories/session';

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

const TYPED = 'https://typed.example.org';
const list = (...repositories: object[]) => ok({ repositories });
const SIGNED_IN = t('repositorySignedIn', { name: OTHER.account.name, role: t('roleModerator') });

const SIGNED_IN_UKRAINIAN = new Translator(Language.Ukrainian).t('repositorySignedIn', {
  name: OTHER.account.name, role: new Translator(Language.Ukrainian).t('roleModerator'),
});

const refused = (error: string, status = 422): RawAnswer => ({ status, payload: { error } });

const Probe = () => {
  const repositories = useRepositories();

  const {
    rows, loading, error, addError, busy, canAdd, address, focus,
  } = repositories;

  return (
    <div>
      <p className="probe__loading">{String(loading)}</p>
      <p className="probe__error">{error}</p>
      <p className="probe__add-error">{addError}</p>
      <p className="probe__busy">{String(busy)}</p>
      <p className="probe__can-add">{String(canAdd)}</p>
      <p className="probe__address">{address}</p>
      <p
        className="probe__focus"
        data-address={focus.address ?? 'field'}
        data-control={focus.control ?? 'none'}
        data-tick={focus.tick}
      />
      <ul>
        {rows.map((row) => (
          <li
            key={row.address}
            className="probe__row"
            data-address={row.address}
            data-confirming={String(row.confirming)}
            data-added={String(row.added)}
          >
            <span className="probe__name">{row.name}</span>
            <span className="probe__account">{row.account ?? ''}</span>
            <span className="probe__failure">{row.error ?? ''}</span>
            <span className="probe__notice">{row.notice ?? ''}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="probe__type" onClick={() => repositories.setAddress(TYPED)}>type</button>
      <button type="button" className="probe__add" onClick={() => repositories.add(` ${NEW.address} `)}>add</button>
      <button type="button" className="probe__remove" onClick={() => repositories.remove(OTHER.address)}>remove</button>
      <button type="button" className="probe__confirm" onClick={() => repositories.confirmRemove(OTHER.address)}>confirm</button>
      <button type="button" className="probe__keep" onClick={() => repositories.keep(OTHER.address)}>keep</button>
      <button type="button" className="probe__sign-out" onClick={() => repositories.signOut(OTHER)}>sign out</button>
      <button type="button" className="probe__sign-in" onClick={() => repositories.signIn(BUILT_IN)}>sign in</button>
      <button type="button" className="probe__reload" onClick={() => repositories.reload()}>reload</button>
    </div>
  );
};

const mount = async (routes: Record<string, Route>, language = 'en') => {
  const http = fakeHttp({ [LIST]: list(BUILT_IN, OTHER), ...routes });

  const view = renderApp(
    <RepositoriesProvider><Probe /></RepositoriesProvider>,
    { http, state: appState(), language },
  );

  return { ...view, http };
};

const click = (name: string) => getElement(`.probe__${name}`);
const text = (name: string) => getElement(`.probe__${name}`).textContent;
const focus = () => getElement('.probe__focus').dataset;
const rowOf = (address: string) => getElement(`.probe__row[data-address="${address}"]`);
const found = (address: string) => findElement(`.probe__row[data-address="${address}"]`);
const inRow = (address: string, part: string) => getElement(`.probe__${part}`, rowOf(address)).textContent;
const told = () => allElements('.probe__notice').filter((notice) => notice.textContent);

interface Made { calls: readonly { method: string; path: string; body?: unknown }[] }

const calls = (http: Made, method: string) => (
  http.calls.filter((call) => call.method === method)
);

const reads = (http: Made) => (
  http.calls.filter((call) => call.method === 'GET' && call.path === '/api/repositories').length
);

describe('<RepositoriesProvider>', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  describe('reading', () => {
    it('is read from the server when it is first needed, and says it is loading until then', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [LIST]: () => held.promise });
      expect(text('loading')).toBe('true');
      expect(text('busy')).toBe('false');
      expect(text('can-add')).toBe('false');
      await act(async () => held.resolve(list(BUILT_IN)));
      await waitFor(() => expect(text('loading')).toBe('false'));
      expect(text('can-add')).toBe('true');
    });

    it('lists each repository with who is signed in', async () => {
      await mount({});
      await found(OTHER.address);
      expect(allElements('.probe__row')).toHaveLength(2);
      expect(inRow(BUILT_IN.address, 'name')).toBe(BUILT_IN.name);
      expect(inRow(BUILT_IN.address, 'account')).toBe('');
      expect(inRow(OTHER.address, 'name')).toBe(OTHER.name);
      expect(inRow(OTHER.address, 'account')).toBe(SIGNED_IN);
    });

    it('says why the list could not be read when the server refuses', async () => {
      await mount({ [LIST]: refused('Nope', 500) });
      await waitFor(() => expect(text('error')).toBe('Nope.'));
      expect(text('loading')).toBe('false');
    });

    it('says the app is not responding when the server does not answer', async () => {
      await mount({ [LIST]: new Error('down') });
      await waitFor(() => expect(text('error')).toBe(t('notResponding')));
      expect(text('can-add')).toBe('false');
    });

    it('can be read again, and a good answer clears the problem', async () => {
      let healthy = false;

      const { user, http } = await mount({
        [LIST]: () => (healthy ? list(BUILT_IN) : refused('Nope', 500)),
      });

      await waitFor(() => expect(text('error')).toBe('Nope.'));
      healthy = true;
      await user.click(click('reload'));
      await waitFor(() => expect(text('error')).toBe(''));
      expect(reads(http)).toBe(2);
    });

    it('names the account in the language of the interface, which can change', async () => {
      await mount({}, 'uk');
      await found(OTHER.address);
      expect(inRow(OTHER.address, 'account')).toBe(SIGNED_IN_UKRAINIAN);
    });

    it('drops an answer that comes after the provider is gone', async () => {
      const held = deferred<RawAnswer>();
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { unmount } = await mount({ [LIST]: () => held.promise });
      unmount();
      await act(async () => held.resolve(list(BUILT_IN)));
      expect(error).not.toHaveBeenCalled();
    });
  });

  describe('adding', () => {
    it('sends the address without its spaces and lists the repository that came of it', async () => {
      const { user, http } = await mount({ [ADD]: list(BUILT_IN, OTHER, NEW) });
      await found(OTHER.address);
      await user.click(click('add'));
      await found(NEW.address);
      expect(inRow(NEW.address, 'name')).toBe(NEW.name);
      expect(rowOf(NEW.address).dataset.added).toBe('true');
      expect(calls(http, 'POST')[0]?.body).toEqual({ address: NEW.address });
    });

    it('reads the messages of the repositories again once one is added', async () => {
      const { user, http } = await mount({ [ADD]: list(BUILT_IN, OTHER, NEW) });
      await found(OTHER.address);
      await user.click(click('add'));
      await found(NEW.address);
      await waitFor(() => expect(http.calls.filter((call) => call.path === '/api/messages')).toHaveLength(2));
    });

    it('clears the typed address after an addition, and asks to focus the field', async () => {
      const { user } = await mount({ [ADD]: list(BUILT_IN, OTHER, NEW) });
      await found(OTHER.address);
      await user.click(click('type'));
      expect(text('address')).toBe(TYPED);
      await user.click(click('add'));
      await found(NEW.address);
      expect(text('address')).toBe('');
      expect({ ...focus() }).toEqual({ address: 'field', control: 'none', tick: '1' });
    });

    it('says why an address is refused, keeps what was typed and still asks to focus it', async () => {
      const { user } = await mount({ [ADD]: refused('That address does not answer') });
      await found(OTHER.address);
      await user.click(click('type'));
      await user.click(click('add'));
      await waitFor(() => expect(text('add-error')).toBe('That address does not answer.'));
      expect(text('address')).toBe(TYPED);
      expect({ ...focus() }).toEqual({ address: 'field', control: 'none', tick: '1' });
    });

    it('says the app is not responding when the server does not answer an addition', async () => {
      const { user } = await mount({ [ADD]: new Error('down') });
      await found(OTHER.address);
      await user.click(click('add'));
      await waitFor(() => expect(text('add-error')).toBe(NOT_RESPONDING));
    });

    it('takes no address before the list has been read', async () => {
      const held = deferred<RawAnswer>();
      const { user, http } = await mount({ [LIST]: () => held.promise });
      await user.click(click('add'));
      expect(calls(http, 'POST')).toHaveLength(0);
    });

    it('runs one request at a time: a second addition while one runs is ignored', async () => {
      const held = deferred<RawAnswer>();
      const { user, http } = await mount({ [ADD]: () => held.promise });
      await found(OTHER.address);
      await user.click(click('add'));
      await waitFor(() => expect(text('busy')).toBe('true'));
      await user.click(click('add'));
      expect(calls(http, 'POST')).toHaveLength(1);
      await act(async () => held.resolve(list(BUILT_IN, OTHER, NEW)));
    });
  });

  describe('removing', () => {
    it('asks for confirmation on the row first, and keeping takes it back', async () => {
      const { user, http } = await mount({});
      await found(OTHER.address);
      await user.click(click('confirm'));
      expect(rowOf(OTHER.address).dataset.confirming).toBe('true');
      expect({ ...focus() }).toMatchObject({ address: OTHER.address, control: 'keep' });
      await user.click(click('keep'));
      expect(rowOf(OTHER.address).dataset.confirming).toBe('false');
      expect({ ...focus() }).toMatchObject({ address: OTHER.address, control: 'remove' });
      expect(calls(http, 'DELETE')).toHaveLength(0);
    });

    it('does not offer to confirm the removal of the built-in repository', async () => {
      const Builtin = () => {
        const { confirmRemove, rows } = useRepositories();

        return (
          <>
            <button type="button" className="probe__try" onClick={() => confirmRemove(BUILT_IN.address)}>try</button>
            <p className="probe__rows">{rows.length}</p>
            <p className="probe__confirming">{rows.some((row) => row.confirming) ? 'yes' : 'no'}</p>
          </>
        );
      };

      const http = fakeHttp({ [LIST]: list(BUILT_IN, OTHER) });

      const { user } = renderApp(
        <RepositoriesProvider><Builtin /></RepositoriesProvider>,
        { http, state: appState() },
      );

      await waitFor(() => expect(text('rows')).toBe('2'));
      await user.click(click('try'));
      expect(text('confirming')).toBe('no');
    });

    it('removes the repository and puts the focus on the add field', async () => {
      const { user, http } = await mount({ [REMOVE]: list(BUILT_IN) });
      await found(OTHER.address);
      await user.click(click('remove'));
      await waitFor(() => expect(queryElement(`.probe__row[data-address="${OTHER.address}"]`)).toBeNull());
      expect(calls(http, 'DELETE')[0]?.body).toEqual({ address: OTHER.address });
      expect({ ...focus() }).toEqual({ address: 'field', control: 'none', tick: '1' });
    });

    it('says on the row why it was refused, reads the list again and keeps the focus on Remove', async () => {
      const { user, http } = await mount({ [REMOVE]: refused('Books are linked') });
      await found(OTHER.address);
      await user.click(click('remove'));
      await waitFor(() => expect(inRow(OTHER.address, 'failure')).toBe('Books are linked.'));
      expect(reads(http)).toBe(2);
      expect({ ...focus() }).toMatchObject({ address: OTHER.address, control: 'remove' });
    });

    it('says the app is not responding on the row when the server does not answer', async () => {
      const { user } = await mount({ [REMOVE]: new Error('down') });
      await found(OTHER.address);
      await user.click(click('remove'));
      await waitFor(() => expect(inRow(OTHER.address, 'failure')).toBe(NOT_RESPONDING));
    });

    it('says above the list why a removal was refused when the repository has left the list meanwhile', async () => {
      let reading = 0;

      const { user } = await mount({
        [LIST]: () => {
          reading += 1;

          return reading === 1 ? list(BUILT_IN, OTHER) : list(BUILT_IN);
        },
        [REMOVE]: refused('Already gone'),
      });

      await found(OTHER.address);
      await user.click(click('remove'));
      await waitFor(() => expect(text('error')).toBe('Already gone.'));
    });
  });

  describe('signing out', () => {
    it('ends the session, reads the list again and asks for the focus on Sign in', async () => {
      let signedIn = true;

      const { user, http } = await mount({
        [LIST]: () => list(BUILT_IN, { ...OTHER, account: signedIn ? OTHER.account : null }),
        [SESSION]: () => {
          signedIn = false;

          return ok({ sessionEnded: true });
        },
      });

      await waitFor(() => expect(inRow(OTHER.address, 'account')).toBe(SIGNED_IN));
      await user.click(click('sign-out'));
      await waitFor(() => expect(inRow(OTHER.address, 'account')).toBe(''));

      expect(calls(http, 'DELETE').find((call) => call.path.endsWith('session'))?.body)
        .toEqual({ repository: OTHER.address });

      expect(reads(http)).toBe(2);
      expect({ ...focus() }).toMatchObject({ address: OTHER.address, control: 'sign-in' });
    });

    it('says on the row when the repository could not be told, until the next request', async () => {
      const { user } = await mount({ [SESSION]: ok({ sessionEnded: false }) });
      await found(OTHER.address);
      await user.click(click('sign-out'));
      await waitFor(() => expect(inRow(OTHER.address, 'notice')).toBe(t('repositorySignedOutHere')));
      await user.click(click('reload'));
      await user.click(click('sign-out'));
      await waitFor(() => expect(told()).toHaveLength(1));
    });

    it('says why on the row when it is refused, and reads the list again', async () => {
      const { user, http } = await mount({ [SESSION]: refused('Not allowed', 403) });
      await found(OTHER.address);
      await user.click(click('sign-out'));
      await waitFor(() => expect(inRow(OTHER.address, 'failure')).toBe('Not allowed.'));
      expect(reads(http)).toBe(2);
    });

    it('says the app is not responding on the row when the server does not answer', async () => {
      const { user } = await mount({ [SESSION]: new Error('down') });
      await found(OTHER.address);
      await user.click(click('sign-out'));
      await waitFor(() => expect(inRow(OTHER.address, 'failure')).toBe(NOT_RESPONDING));
    });
  });

  describe('signing in', () => {
    it('opens the sign-in question over the page, reads the list after and asks for the focus on the row', async () => {
      const { user, http } = await mount({});
      await found(OTHER.address);
      await user.click(click('sign-in'));
      await findElement('.dialog.sign-in');
      expect(text('busy')).toBe('true');
      const readsWhileAsking = reads(http);
      await user.click(getElement('.sign-in__cancel'));
      await waitFor(() => expect(reads(http)).toBe(readsWhileAsking + 1));
      await waitFor(() => expect(text('busy')).toBe('false'));
      expect({ ...focus() }).toMatchObject({ address: BUILT_IN.address, control: 'sign-in' });
    });
  });
});
