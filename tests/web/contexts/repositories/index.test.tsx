import { act, screen, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { RepositoriesProvider, useRepositories } from '@contexts/repositories';
import { appState } from '../../support/app-state';
import deferred from '../../support/deferred';
import fakeHttp, { ok, type Route } from '../../support/fake-http';
import renderApp from '../../support/render-app';

const LIST = 'GET /api/repositories';
const ADD = 'POST /api/repositories';
const REMOVE = 'DELETE /api/repositories';
const SESSION = 'DELETE /api/repositories/session';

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

const Probe = () => {
  const repositories = useRepositories();

  const {
    rows, loading, error, addError, busy, canAdd, address, focus,
  } = repositories;

  return (
    <div>
      <p>{`loading: ${loading}`}</p>
      <p>{`error: ${error}`}</p>
      <p>{`add error: ${addError}`}</p>
      <p>{`busy: ${busy} canAdd: ${canAdd} address: ${address}`}</p>
      <p>{`focus: ${focus.address ?? 'field'} ${focus.control ?? 'none'} ${focus.tick}`}</p>
      <ul>
        {rows.map((row) => (
          <li key={row.address}>
            {`${row.name} | ${row.account ?? 'no account'} | confirming: ${row.confirming} | busy: ${row.busy ?? 'no'} | ${row.error ?? ''} | ${row.notice ?? ''} | new: ${row.added}`}
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => repositories.setAddress('https://typed.example.org')}>type</button>
      <button type="button" onClick={() => repositories.add(' https://new.example.org ')}>add</button>
      <button type="button" onClick={() => repositories.remove(OTHER.address)}>remove</button>
      <button type="button" onClick={() => repositories.confirmRemove(OTHER.address)}>confirm</button>
      <button type="button" onClick={() => repositories.keep(OTHER.address)}>keep</button>
      <button type="button" onClick={() => repositories.signOut(OTHER)}>sign out</button>
      <button type="button" onClick={() => repositories.signIn(BUILT_IN)}>sign in</button>
      <button type="button" onClick={() => repositories.reload()}>reload</button>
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

const click = (name: string) => screen.getByRole('button', { name });

const reads = (http: { calls: readonly { method: string; path: string }[] }) => (
  http.calls.filter((call) => call.method === 'GET' && call.path === '/api/repositories').length
);

describe('the repositories list', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  describe('reading', () => {
    it('is read from the server when it is first needed, and says it is loading until then', async () => {
      const held = deferred<RawAnswer>();
      await mount({ [LIST]: () => held.promise });
      expect(screen.getByText('loading: true')).toBeInTheDocument();
      expect(screen.getByText(/busy: false canAdd: false/)).toBeInTheDocument();
      await act(async () => held.resolve(list(BUILT_IN)));
      expect(await screen.findByText('loading: false')).toBeInTheDocument();
      expect(screen.getByText(/canAdd: true/)).toBeInTheDocument();
    });

    it('lists each repository with who is signed in', async () => {
      await mount({});
      await screen.findByText(/Hedgehog \| no account/);
      expect(screen.getByText(/Archive \| Signed in as Olena \(moderator\)/)).toBeInTheDocument();
    });

    it('says why the list could not be read when the server refuses', async () => {
      await mount({ [LIST]: refused('Nope', 500) });
      expect(await screen.findByText('error: Nope.')).toBeInTheDocument();
      expect(screen.getByText('loading: false')).toBeInTheDocument();
    });

    it('says the app is not responding when the server does not answer', async () => {
      await mount({ [LIST]: new Error('down') });
      expect(await screen.findByText(/error: Reviewer is not responding/)).toBeInTheDocument();
      expect(screen.getByText(/canAdd: false/)).toBeInTheDocument();
    });

    it('can be read again, and a good answer clears the problem', async () => {
      let healthy = false;

      const { user, http } = await mount({
        [LIST]: () => (healthy ? list(BUILT_IN) : refused('Nope', 500)),
      });

      await screen.findByText('error: Nope.');
      healthy = true;
      await user.click(click('reload'));
      expect(await screen.findByText(/^error:\s*$/)).toBeInTheDocument();
      expect(reads(http)).toBe(2);
    });

    it('names the account in the language of the interface, which can change', async () => {
      await mount({}, 'uk');
      expect(await screen.findByText(/Archive \| .*Olena/)).not.toHaveTextContent('Signed in as');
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
      await screen.findByText(/Archive/);
      await user.click(click('add'));
      expect(await screen.findByText(/Newcomer .*new: true/)).toBeInTheDocument();
      const call = http.calls.find((made) => made.method === 'POST');
      expect(call?.body).toEqual({ address: 'https://new.example.org' });
    });

    it('clears the typed address after an addition, and asks to focus the field', async () => {
      const { user } = await mount({ [ADD]: list(BUILT_IN, OTHER, NEW) });
      await screen.findByText(/Archive/);
      await user.click(click('type'));
      expect(screen.getByText(/address: https:\/\/typed.example.org/)).toBeInTheDocument();
      await user.click(click('add'));
      await screen.findByText(/new: true/);
      expect(screen.getByText(/address:$/)).toBeInTheDocument();
      expect(screen.getByText('focus: field none 1')).toBeInTheDocument();
    });

    it('says why an address is refused, keeps what was typed and still asks to focus it', async () => {
      const { user } = await mount({ [ADD]: refused('That address does not answer') });
      await screen.findByText(/Archive/);
      await user.click(click('type'));
      await user.click(click('add'));
      expect(await screen.findByText('add error: That address does not answer.')).toBeInTheDocument();
      expect(screen.getByText(/address: https:\/\/typed.example.org/)).toBeInTheDocument();
      expect(screen.getByText('focus: field none 1')).toBeInTheDocument();
    });

    it('says the app is not responding when the server does not answer an addition', async () => {
      const { user } = await mount({ [ADD]: new Error('down') });
      await screen.findByText(/Archive/);
      await user.click(click('add'));
      expect(await screen.findByText('add error: Reviewer is not responding.')).toBeInTheDocument();
    });

    it('takes no address before the list has been read', async () => {
      const held = deferred<RawAnswer>();
      const { user, http } = await mount({ [LIST]: () => held.promise });
      await user.click(click('add'));
      expect(http.calls.filter((call) => call.method === 'POST')).toHaveLength(0);
    });

    it('runs one request at a time: a second addition while one runs is ignored', async () => {
      const held = deferred<RawAnswer>();
      const { user, http } = await mount({ [ADD]: () => held.promise });
      await screen.findByText(/Archive/);
      await user.click(click('add'));
      await screen.findByText(/busy: true/);
      await user.click(click('add'));
      expect(http.calls.filter((call) => call.method === 'POST')).toHaveLength(1);
      await act(async () => held.resolve(list(BUILT_IN, OTHER, NEW)));
    });
  });

  describe('removing', () => {
    it('asks for confirmation on the row first, and keeping takes it back', async () => {
      const { user, http } = await mount({});
      await screen.findByText(/Archive/);
      await user.click(click('confirm'));
      expect(screen.getByText(/Archive .*confirming: true/)).toBeInTheDocument();
      expect(screen.getByText(/focus: https:\/\/ged.example.org keep/)).toBeInTheDocument();
      await user.click(click('keep'));
      expect(screen.getByText(/Archive .*confirming: false/)).toBeInTheDocument();
      expect(screen.getByText(/focus: https:\/\/ged.example.org remove/)).toBeInTheDocument();
      expect(http.calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
    });

    it('does not offer to confirm the removal of the built-in repository', async () => {
      const Builtin = () => {
        const { confirmRemove, rows } = useRepositories();

        return (
          <>
            <button type="button" onClick={() => confirmRemove(BUILT_IN.address)}>try</button>
            <p>{rows.some((row) => row.confirming) ? 'confirming' : 'nothing'}</p>
          </>
        );
      };

      const http = fakeHttp({ [LIST]: list(BUILT_IN, OTHER) });

      const { user } = renderApp(
        <RepositoriesProvider><Builtin /></RepositoriesProvider>,
        { http, state: appState() },
      );

      await waitFor(() => expect(reads(http)).toBe(1));
      await screen.findByText('nothing');
      await user.click(click('try'));
      expect(screen.getByText('nothing')).toBeInTheDocument();
    });

    it('removes the repository and puts the focus on the add field', async () => {
      const { user, http } = await mount({ [REMOVE]: list(BUILT_IN) });
      await screen.findByText(/Archive/);
      await user.click(click('remove'));
      await waitFor(() => expect(screen.queryByText(/Archive/)).not.toBeInTheDocument());

      expect(http.calls.find((call) => call.method === 'DELETE')?.body)
        .toEqual({ address: OTHER.address });

      expect(screen.getByText('focus: field none 1')).toBeInTheDocument();
    });

    it('says on the row why it was refused, reads the list again and keeps the focus on Remove', async () => {
      const { user, http } = await mount({ [REMOVE]: refused('Books are linked') });
      await screen.findByText(/Archive/);
      await user.click(click('remove'));
      expect(await screen.findByText(/Archive .*Books are linked\./)).toBeInTheDocument();
      expect(reads(http)).toBe(2);
      expect(screen.getByText(/focus: https:\/\/ged.example.org remove/)).toBeInTheDocument();
    });

    it('says the app is not responding on the row when the server does not answer', async () => {
      const { user } = await mount({ [REMOVE]: new Error('down') });
      await screen.findByText(/Archive/);
      await user.click(click('remove'));
      expect(await screen.findByText(/Archive .*Reviewer is not responding\./)).toBeInTheDocument();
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

      await screen.findByText(/Archive/);
      await user.click(click('remove'));
      expect(await screen.findByText('error: Already gone.')).toBeInTheDocument();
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

      await screen.findByText(/Archive \| Signed in/);
      await user.click(click('sign out'));
      expect(await screen.findByText(/Archive \| no account/)).toBeInTheDocument();

      expect(http.calls.find((call) => call.method === 'DELETE' && call.path.endsWith('session'))?.body)
        .toEqual({ repository: OTHER.address });

      expect(reads(http)).toBe(2);
      expect(screen.getByText(/focus: https:\/\/ged.example.org sign-in/)).toBeInTheDocument();
    });

    it('says on the row when the repository could not be told, until the next request', async () => {
      const { user } = await mount({ [SESSION]: ok({ sessionEnded: false }) });
      await screen.findByText(/Archive/);
      await user.click(click('sign out'));
      expect(await screen.findByText(/Signed out on this computer/)).toBeInTheDocument();
      await user.click(click('reload'));
      await user.click(click('sign out'));
      await waitFor(() => expect(screen.getAllByText(/Signed out on this computer/)).toHaveLength(1));
    });

    it('says why on the row when it is refused, and reads the list again', async () => {
      const { user, http } = await mount({ [SESSION]: refused('Not allowed', 403) });
      await screen.findByText(/Archive/);
      await user.click(click('sign out'));
      expect(await screen.findByText(/Archive .*Not allowed\./)).toBeInTheDocument();
      expect(reads(http)).toBe(2);
    });

    it('says the app is not responding on the row when the server does not answer', async () => {
      const { user } = await mount({ [SESSION]: new Error('down') });
      await screen.findByText(/Archive/);
      await user.click(click('sign out'));
      expect(await screen.findByText(/Archive .*Reviewer is not responding\./)).toBeInTheDocument();
    });
  });

  describe('signing in', () => {
    it('opens the sign-in question over the page, reads the list after and asks for the focus on the row', async () => {
      const { user, http } = await mount({});
      await screen.findByText(/Archive/);
      await user.click(click('sign in'));
      expect(await screen.findByRole('dialog', { name: /Sign in/ })).toBeInTheDocument();
      expect(screen.getByText(/busy: true/)).toBeInTheDocument();
      const readsWhileAsking = reads(http);
      await user.click(screen.getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(reads(http)).toBe(readsWhileAsking + 1));
      await screen.findByText(/busy: false/);
      expect(screen.getByText(/focus: https:\/\/ged.hedgehogsolutions.org sign-in/)).toBeInTheDocument();
    });
  });
});
