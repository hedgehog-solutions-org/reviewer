import { act, screen, waitFor } from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import Dialog from '@components/dialog';
import dialogStack from '@hooks/dialog-stack';
import reportBug from '@contexts/services/report-bug';
import { useSignIn } from '@contexts/sign-in';
import deferred from '../../support/deferred';
import fakeHttp, { ok, type Route } from '../../support/fake-http';
import { appState } from '../../support/app-state';
import renderApp from '../../support/render-app';

const REPO = { address: 'https://r.example.org', name: 'Archive' };
const CODE = 'POST /api/repositories/code';
const SESSION = 'POST /api/repositories/session';
const LIST = 'GET /api/repositories';
const ACCOUNT = ok({ account: { id: 'a1', name: 'Olena', role: 'contributor' } });
const refused = (payload: object, status = 422): RawAnswer => ({ status, payload });
const NOT_RESPONDING = 'Reviewer is not responding';

const Probe = () => {
  const { ask } = useSignIn();
  const [answer, setAnswer] = useState('none');

  const start = () => {
    ask(REPO).then((signedIn) => setAnswer(`answer: ${signedIn}`)).catch(reportBug);
  };

  return (
    <div>
      <button type="button" onClick={start}>Ask</button>
      <p>{answer}</p>
    </div>
  );
};

const email = () => screen.getByLabelText('E-mail address');
const code = () => screen.getByLabelText('Code from the e-mail');
const button = (name: string) => screen.getByRole('button', { name });

const open = async (routes: Record<string, Route> = {}) => {
  const http = fakeHttp({ [LIST]: ok({ repositories: [] }), ...routes });
  const view = renderApp(<Probe />, { http, state: appState() });
  await view.user.click(button('Ask'));

  return { ...view, http };
};

const reachCode = async (view: Awaited<ReturnType<typeof open>>) => {
  await view.user.type(email(), 'o@example.org');
  await view.user.click(button('Send code'));
  await screen.findByLabelText('Code from the e-mail');
};

describe('signing in', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  it('opens on the e-mail step with the repository named, its address shown, the e-mail focused', async () => {
    await open();
    expect(screen.getByRole('dialog', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByText('Archive')).toHaveClass('sign-in__name');
    expect(screen.getByText('https://r.example.org')).toBeVisible();
    expect(email()).toHaveFocus();
    expect(screen.queryByLabelText('Code from the e-mail')).toBeNull();
    expect(screen.getByText('A code to sign in with will be sent to this address.')).toBeInTheDocument();
  });

  it('hides the address once the list says this is the built-in repository', async () => {
    const list = ok({ repositories: [{ ...REPO, builtIn: true, account: null }] });
    await open({ [LIST]: list });
    await waitFor(() => expect(screen.queryByText('https://r.example.org')).toBeNull());
  });

  it('keeps the address shown for a repository the list does not call built-in', async () => {
    const list = ok({ repositories: [{ ...REPO, builtIn: false, account: null }] });
    const { http } = await open({ [LIST]: list });
    await waitFor(() => expect(http.calls.map((call) => call.path)).toContain('/api/repositories'));
    expect(screen.getByText('https://r.example.org')).toBeInTheDocument();
  });

  it('keeps the address shown when the list does not answer', async () => {
    const view = await open({ [LIST]: new Error('down') });
    await waitFor(() => expect(view.http.calls).toHaveLength(1));
    expect(screen.getByText('https://r.example.org')).toBeInTheDocument();
  });

  it('sending the code asks the repository to mail the trimmed address', async () => {
    const { http, user } = await open({ [CODE]: ok({}) });
    await user.type(email(), '  o@example.org ');
    await user.click(button('Send code'));

    expect(http.calls.find((call) => call.path.endsWith('/code'))?.body)
      .toEqual({ repository: REPO.address, email: 'o@example.org' });
  });

  it('with no e-mail typed nothing is sent and the e-mail field gets the focus', async () => {
    const { http, user } = await open();
    await user.click(button('Send code'));
    expect(http.calls.filter((call) => call.method === 'POST')).toEqual([]);
    expect(email()).toHaveFocus();
  });

  it('after the code is sent the e-mail is read-only, its hint gone, the code focused, the button reads Sign in', async () => {
    const view = await open({ [CODE]: ok({}) });
    await reachCode(view);
    expect(email()).toHaveAttribute('readonly');
    expect(screen.queryByText('A code to sign in with will be sent to this address.')).toBeNull();
    expect(screen.getByText('A code was sent to your e-mail address.')).toBeInTheDocument();
    expect(code()).toHaveFocus();
    expect(button('Sign in')).toHaveAttribute('type', 'submit');
  });

  it('a refusal to send a code is shown as a sentence and the dialog stays on the e-mail step', async () => {
    const view = await open({ [CODE]: refused({ error: 'no such address' }) });
    await view.user.type(email(), 'o@example.org');
    await view.user.click(button('Send code'));
    expect(await screen.findByText('No such address.')).toHaveClass('sign-in__error');
    expect(screen.queryByLabelText('Code from the e-mail')).toBeNull();
  });

  it('too many codes asked for says to wait a while', async () => {
    const view = await open({ [CODE]: refused({ error: 'x', code: 'too_many_requests' }, 429) });
    await view.user.type(email(), 'o@example.org');
    await view.user.click(button('Send code'));
    expect(await screen.findByText('Too many codes were asked for: wait a while and try again.')).toBeVisible();
  });

  it('a repository that does not answer is said not to respond', async () => {
    const view = await open({ [CODE]: new Error('down') });
    await view.user.type(email(), 'o@example.org');
    await view.user.click(button('Send code'));
    expect(await screen.findByText(NOT_RESPONDING)).toHaveClass('sign-in__error');
  });

  it('signing in sends the address, the e-mail and the code, answers true and closes', async () => {
    const view = await open({ [CODE]: ok({}), [SESSION]: ACCOUNT });
    await reachCode(view);
    await view.user.type(code(), ' 123456 ');
    await view.user.click(button('Sign in'));
    expect(await screen.findByText('answer: true')).toBeInTheDocument();

    expect(view.http.calls.find((call) => call.path.endsWith('/session'))?.body)
      .toEqual({ repository: REPO.address, email: 'o@example.org', code: '123456' });

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('with no code typed nothing is sent and the code field gets the focus', async () => {
    const view = await open({ [CODE]: ok({}) });
    await reachCode(view);
    await view.user.click(button('Sign in'));
    expect(view.http.calls.filter((call) => call.path.endsWith('/session'))).toEqual([]);
    expect(code()).toHaveFocus();
  });

  it('a refused code says it is not right and lets the person try again', async () => {
    const view = await open({
      [CODE]: ok({}), [SESSION]: refused({ error: 'x', code: 'wrong_code' }, 401),
    });

    await reachCode(view);
    await view.user.type(code(), '000000');
    await view.user.click(button('Sign in'));

    expect(await screen.findByText('That code is not right, or no longer valid: check it, or send a new code.'))
      .toHaveClass('sign-in__error');

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(code()).toHaveValue('000000');
  });

  it('a first sign-in asks for the name, with the same code sent again with it', async () => {
    let attempt = 0;

    const view = await open({
      [CODE]: ok({}),
      [SESSION]: () => {
        attempt += 1;

        return attempt === 1 ? refused({ error: 'a name is needed', code: 'name_required', need: 'name' }) : ACCOUNT;
      },
    });

    await reachCode(view);
    await view.user.type(code(), '123456');
    await view.user.click(button('Sign in'));
    const name = await screen.findByLabelText('Your name, as others will see it');
    expect(name).toHaveFocus();
    expect(screen.getByText('This is your first sign-in here: choose the name shown with your work.')).toBeVisible();
    expect(screen.queryByText('a name is needed')).toBeNull();
    await view.user.type(name, ' Olena ');
    await view.user.click(button('Sign in'));
    expect(await screen.findByText('answer: true')).toBeInTheDocument();
    const sent = view.http.calls.filter((call) => call.path.endsWith('/session')).map((call) => call.body);

    expect(sent[1]).toEqual({
      repository: REPO.address, email: 'o@example.org', code: '123456', name: 'Olena',
    });
  });

  it('a first sign-in that needs consent shows the consent text and sends consent true once ticked', async () => {
    let attempt = 0;

    const view = await open({
      [CODE]: ok({}),
      [SESSION]: () => {
        attempt += 1;

        return attempt === 1 ? refused({ error: 'consent', code: 'consent_required', need: 'consent' }) : ACCOUNT;
      },
    });

    await reachCode(view);
    await view.user.type(code(), '123456');
    await view.user.click(button('Sign in'));
    const box = await screen.findByRole('checkbox');
    expect(box).toHaveFocus();
    expect(screen.getByText('One more step for a first sign-in: read this and agree.')).toBeVisible();
    expect(screen.getByText('Use an e-mail address you are willing to make public.')).toBeVisible();
    await view.user.click(box);
    await view.user.click(button('Sign in'));
    expect(await screen.findByText('answer: true')).toBeInTheDocument();

    expect(view.http.calls.filter((call) => call.path.endsWith('/session'))[1]?.body).toEqual({
      repository: REPO.address, email: 'o@example.org', code: '123456', consent: true,
    });
  });

  it('a name asked for and left empty is complained of and nothing is sent', async () => {
    const view = await open({
      [CODE]: ok({}), [SESSION]: refused({ error: 'n', code: 'name_required', need: 'name' }),
    });

    await reachCode(view);
    await view.user.type(code(), '123456');
    await view.user.click(button('Sign in'));
    await screen.findByLabelText('Your name, as others will see it');
    await view.user.click(button('Sign in'));
    expect(screen.getByText('Type your name.')).toHaveClass('sign-in__error');
    expect(screen.getByLabelText('Your name, as others will see it')).toHaveFocus();
    expect(view.http.calls.filter((call) => call.path.endsWith('/session'))).toHaveLength(1);
  });

  it('a consent asked for and not ticked is complained of and nothing is sent', async () => {
    const view = await open({
      [CODE]: ok({}), [SESSION]: refused({ error: 'c', code: 'consent_required', need: 'consent' }),
    });

    await reachCode(view);
    await view.user.type(code(), '123456');
    await view.user.click(button('Sign in'));
    await screen.findByRole('checkbox');
    await view.user.click(button('Sign in'));
    expect(screen.getByText('Tick the box to agree.')).toHaveClass('sign-in__error');
    expect(screen.getByRole('checkbox')).toHaveFocus();
    expect(view.http.calls.filter((call) => call.path.endsWith('/session'))).toHaveLength(1);
  });

  it('a new code is asked for with the same e-mail, the typed code cleared and the code focused', async () => {
    const view = await open({ [CODE]: ok({}) });
    await reachCode(view);
    await view.user.type(code(), '111');
    await view.user.click(button('Send a new code'));
    await waitFor(() => expect(view.http.calls.filter((call) => call.path.endsWith('/code'))).toHaveLength(2));
    await waitFor(() => expect(code()).toHaveValue(''));
    expect(code()).toHaveFocus();

    expect(view.http.calls.filter((call) => call.path.endsWith('/code'))[1]?.body)
      .toEqual({ repository: REPO.address, email: 'o@example.org' });
  });

  it('another address goes back to the e-mail with the code, the error and the first-sign-in fields gone', async () => {
    const view = await open({
      [CODE]: ok({}), [SESSION]: refused({ error: 'n', code: 'name_required', need: 'name' }),
    });

    await reachCode(view);
    await view.user.type(code(), '123456');
    await view.user.click(button('Sign in'));
    await screen.findByLabelText('Your name, as others will see it');
    await view.user.click(button('Use another address'));
    expect(screen.queryByLabelText('Code from the e-mail')).toBeNull();
    expect(screen.queryByLabelText('Your name, as others will see it')).toBeNull();
    expect(email()).not.toHaveAttribute('readonly');
    expect(email()).toHaveFocus();
    expect(button('Send code')).toBeInTheDocument();
    await view.user.click(button('Send code'));
    expect(await screen.findByLabelText('Code from the e-mail')).toHaveValue('');
  });

  it('while a request is out every button is disabled and Escape does not cancel', async () => {
    const held = deferred<RawAnswer>();
    const view = await open({ [CODE]: ok({}), [SESSION]: () => held.promise });
    await reachCode(view);
    await view.user.type(code(), '123456');
    await view.user.click(button('Sign in'));

    ['Sign in', 'Send a new code', 'Use another address', 'Cancel'].forEach((name) => {
      expect(button(name)).toBeDisabled();
    });

    await view.user.keyboard('{Escape}');
    expect(screen.getByRole('dialog', { name: 'Sign in' })).toBeInTheDocument();
    held.resolve(ACCOUNT);
    expect(await screen.findByText('answer: true')).toBeInTheDocument();
  });

  it('the button that sent the request shows the wait: Send code, then Sign in, or Send a new code', async () => {
    const first = deferred<RawAnswer>();
    const again = deferred<RawAnswer>();
    const session = deferred<RawAnswer>();
    let codes = 0;

    const view = await open({
      [CODE]: () => {
        codes += 1;

        return codes === 1 ? first.promise : again.promise;
      },
      [SESSION]: () => session.promise,
    });

    const spinners = () => (
      [...document.querySelectorAll('.spinner')].map((each) => each.parentElement)
    );

    await view.user.type(email(), 'o@example.org');
    await view.user.click(button('Send code'));
    expect(spinners()).toEqual([button('Send code')]);
    first.resolve(ok({}));
    await screen.findByLabelText('Code from the e-mail');
    expect(spinners()).toEqual([]);
    await view.user.click(button('Send a new code'));
    expect(spinners()).toEqual([button('Send a new code')]);
    again.resolve(ok({}));
    await waitFor(() => expect(spinners()).toEqual([]));
    await view.user.type(code(), '123456');
    await view.user.click(button('Sign in'));
    expect(spinners()).toEqual([button('Sign in')]);
    session.resolve(ACCOUNT);
    expect(await screen.findByText('answer: true')).toBeInTheDocument();
  });

  it('pressing Enter twice while the first is out sends one request', async () => {
    const held = deferred<RawAnswer>();
    const view = await open({ [CODE]: () => held.promise });
    await view.user.type(email(), 'o@example.org{Enter}{Enter}');
    expect(view.http.calls.filter((call) => call.path.endsWith('/code'))).toHaveLength(1);
    held.resolve(ok({}));
    await screen.findByLabelText('Code from the e-mail');
  });

  it('cancelling answers false and the dialog goes', async () => {
    const { user } = await open();
    await user.click(button('Cancel'));
    expect(await screen.findByText('answer: false')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Escape cancels and answers false', async () => {
    const { user } = await open();
    await user.keyboard('{Escape}');
    expect(await screen.findByText('answer: false')).toBeInTheDocument();
  });

  it('nothing typed outlives the dialog', async () => {
    const view = await open({ [CODE]: ok({}) });
    await view.user.type(email(), 'o@example.org');
    await view.user.click(button('Cancel'));
    await view.user.click(button('Ask'));
    expect(email()).toHaveValue('');
  });

  it('asking while it is already open answers false at once and leaves the dialog as it is', async () => {
    const Twice = () => {
      const { ask } = useSignIn();
      const [answer, setAnswer] = useState('none');

      return (
        <div>
          <button
            type="button"
            onClick={() => {
              ask(REPO).catch(reportBug);
            }}
          >
            First
          </button>
          <button
            type="button"
            onClick={() => {
              ask(REPO).then((a) => setAnswer(`second: ${a}`)).catch(reportBug);
            }}
          >
            Second
          </button>
          <p>{answer}</p>
        </div>
      );
    };

    const http = fakeHttp({ [LIST]: ok({ repositories: [] }) });
    const view = renderApp(<Twice />, { http, state: appState() });
    await view.user.click(button('First'));
    await view.user.type(email(), 'o@e');
    await view.user.click(screen.getByText('Second', { selector: 'button' }));
    expect(await screen.findByText('second: false')).toBeInTheDocument();
    expect(email()).toHaveValue('o@e');
  });

  it('opens over another dialog and Escape cancels only the sign-in', async () => {
    const onCancel = vi.fn();

    const Both = () => {
      const { ask } = useSignIn();
      const [answer, setAnswer] = useState('none');

      return (
        <div>
          <Dialog title="Other" onCancel={onCancel}>
            <button
              type="button"
              onClick={() => {
                ask(REPO).then((a) => setAnswer(`answer: ${a}`)).catch(reportBug);
              }}
            >
              Sign in here
            </button>
          </Dialog>
          <p>{answer}</p>
        </div>
      );
    };

    const http = fakeHttp({ [LIST]: ok({ repositories: [] }) });
    const view = renderApp(<Both />, { http, state: appState() });
    await view.user.click(button('Sign in here'));
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    expect(email()).toHaveFocus();
    await view.user.keyboard('{Escape}');
    expect(await screen.findByText('answer: false')).toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Other' })).toBeInTheDocument();
  });

  it('an answer that arrives after the dialog was cancelled does not answer the next question', async () => {
    const held = deferred<RawAnswer>();
    const view = await open({ [CODE]: ok({}), [SESSION]: () => held.promise });
    await reachCode(view);
    await view.user.type(code(), '123456');
    await view.user.click(button('Sign in'));
    act(() => dialogStack.cancelAll());
    expect(await screen.findByText('answer: false')).toBeInTheDocument();
    await view.user.click(button('Ask'));
    expect(email()).toBeInTheDocument();

    await act(async () => {
      held.resolve(ACCOUNT);

      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });

    expect(screen.getByRole('dialog', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByText('answer: true')).toBeNull();
  });

  it('asking again right after an answer opens a fresh dialog on the e-mail step', async () => {
    const view = await open({ [CODE]: ok({}) });
    await reachCode(view);
    await view.user.click(button('Cancel'));
    await view.user.click(button('Ask'));
    expect(email()).toHaveValue('');
    expect(email()).not.toHaveAttribute('readonly');
    expect(screen.queryByLabelText('Code from the e-mail')).toBeNull();
    expect(button('Send code')).toBeInTheDocument();
  });

  it('a provider that goes away while a question is open answers false', async () => {
    let answered: boolean | undefined;

    const Asker = () => {
      const { ask } = useSignIn();

      return (
        <button
          type="button"
          onClick={() => {
            ask(REPO).then((a) => {
              answered = a;
            }).catch(reportBug);
          }}
        >
          Ask
        </button>
      );
    };

    const http = fakeHttp({ [LIST]: ok({ repositories: [] }) });
    const view = renderApp(<Asker />, { http, state: appState() });
    await view.user.click(button('Ask'));
    view.unmount();
    await waitFor(() => expect(answered).toBe(false));
  });

  it('a sign-in the repository does not answer is said not to respond', async () => {
    const view = await open({ [CODE]: ok({}), [SESSION]: new Error('down') });
    await reachCode(view);
    await view.user.type(code(), '123456');
    await view.user.click(button('Sign in'));
    expect(await screen.findByText(NOT_RESPONDING)).toHaveClass('sign-in__error');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
