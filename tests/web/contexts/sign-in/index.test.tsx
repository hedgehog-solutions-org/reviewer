import { act, waitFor } from '@testing-library/preact';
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
import {
  allElements, findElement, getElement, queryElement,
} from '../../support/elements';
import fakeHttp, { callsBesidesMessages, ok, type Route } from '../../support/fake-http';
import { appState } from '../../support/app-state';
import renderApp, { type RenderAppOptions } from '../../support/render-app';
import { t } from '../../support/words';

const REPO = { address: 'https://r.example.org', name: 'Archive' };
const RULES_PAGE = 'https://r.example.org/v1/rules';

const listing = (protocol: string | null) => ok({
  repositories: [{
    ...REPO, builtIn: false, account: null, protocol,
  }],
});

const CODE = 'POST /api/repositories/code';
const SESSION = 'POST /api/repositories/session';
const LIST = 'GET /api/repositories';
const ACCOUNT = ok({ account: { id: 'a1', name: 'Olena', role: 'contributor' } });
const refused = (payload: object, status = 422): RawAnswer => ({ status, payload });
const EMAIL = 'o@example.org';
const SIGN_IN_CODE = '123456';
const WRONG_CODE = '000000';
const NAME = 'Olena';
const NO_SUCH_ADDRESS = 'no such address';
const NO_SUCH_ADDRESS_SAID = 'No such address.';

const Probe = () => {
  const { ask } = useSignIn();
  const [answer, setAnswer] = useState('');

  const start = () => {
    ask(REPO).then((signedIn) => setAnswer(String(signedIn))).catch(reportBug);
  };

  return (
    <div>
      <button type="button" className="probe__ask" onClick={start}>ask</button>
      <p className="probe__answer">{answer}</p>
    </div>
  );
};

const dialog = () => getElement('.dialog.sign-in');
const email = () => getElement<HTMLInputElement>('.sign-in__input--email');
const code = () => getElement<HTMLInputElement>('.sign-in__input--code');
const submit = () => getElement('.sign-in__submit');
const cancel = () => getElement('.sign-in__cancel');
const newCode = () => getElement('.sign-in__new-code:not(.sign-in__other-address)');
const otherAddress = () => getElement('.sign-in__other-address');
const ask = () => getElement('.probe__ask');
const error = () => getElement('.sign-in__error');
const answer = () => getElement('.probe__answer').textContent;
const answered = (value: string) => waitFor(() => expect(answer()).toBe(value));

const posted = (http: { calls: readonly { path: string; body?: unknown }[] }, end: string) => (
  http.calls.filter((call) => call.path.endsWith(end))
);

const open = async (
  routes: Record<string, Route> = {},
  desktop: RenderAppOptions['desktop'] = {},
) => {
  const http = fakeHttp({ [LIST]: ok({ repositories: [] }), ...routes });
  const view = renderApp(<Probe />, { http, state: appState(), desktop });
  await view.user.click(ask());

  return { ...view, http };
};

const reachCode = async (view: Awaited<ReturnType<typeof open>>) => {
  await view.user.type(email(), EMAIL);
  await view.user.click(submit());
  await findElement('.sign-in__input--code');
};

const signInWith = async (view: Awaited<ReturnType<typeof open>>, typed = SIGN_IN_CODE) => {
  await reachCode(view);
  await view.user.type(code(), typed);
  await view.user.click(submit());
};

describe('useSignIn()', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => vi.restoreAllMocks());

  it('opens on the e-mail step with the repository named, its address shown, the e-mail focused', async () => {
    await open();
    expect(getElement('.dialog__title', dialog()).textContent).toBe(t('signInTitle'));
    expect(getElement('.sign-in__name').textContent).toBe(REPO.name);
    expect(getElement('.sign-in__address')).toBeVisible();
    expect(getElement('.sign-in__address').textContent).toBe(REPO.address);
    expect(email()).toHaveFocus();
    expect(queryElement('.sign-in__input--code')).toBeNull();
    expect(getElement('.sign-in__step--email .sign-in__hint').textContent).toBe(t('signInEmailHint'));
  });

  it('hides the address once the list says this is the built-in repository', async () => {
    const list = ok({
      repositories: [{
        ...REPO, builtIn: true, account: null, protocol: '1.1',
      }],
    });

    await open({ [LIST]: list });
    await waitFor(() => expect(queryElement('.sign-in__address')).toBeNull());
  });

  it('keeps the address shown for a repository the list does not call built-in', async () => {
    const list = ok({
      repositories: [{
        ...REPO, builtIn: false, account: null, protocol: '1.1',
      }],
    });

    const { http } = await open({ [LIST]: list });
    await waitFor(() => expect(http.calls.map((call) => call.path)).toContain('/api/repositories'));
    expect(getElement('.sign-in__address').textContent).toBe(REPO.address);
  });

  it('keeps the address shown when the list does not answer', async () => {
    const view = await open({ [LIST]: new Error('down') });
    await waitFor(() => expect(callsBesidesMessages(view.http)).toHaveLength(1));
    expect(getElement('.sign-in__address').textContent).toBe(REPO.address);
  });

  it('sending the code asks the repository to mail the trimmed address', async () => {
    const { http, user } = await open({ [CODE]: ok({}) });
    await user.type(email(), `  ${EMAIL} `);
    await user.click(submit());

    expect(posted(http, '/code')[0]?.body).toEqual({ repository: REPO.address, email: EMAIL });
  });

  it('with no e-mail typed nothing is sent and the e-mail field gets the focus', async () => {
    const { http, user } = await open();
    await user.click(submit());
    expect(http.calls.filter((call) => call.method === 'POST')).toEqual([]);
    expect(email()).toHaveFocus();
  });

  it('after the code is sent the e-mail is read-only, its hint gone, the code focused, the button signs in', async () => {
    const view = await open({ [CODE]: ok({}) });
    await reachCode(view);
    expect(email()).toHaveAttribute('readonly');
    expect(queryElement('.sign-in__step--email .sign-in__hint')).toBeNull();
    expect(getElement('.sign-in__step--code .sign-in__hint').textContent).toBe(t('signInCodeSent'));
    expect(code()).toHaveFocus();
    expect(submit()).toHaveAttribute('type', 'submit');
    expect(submit().textContent).toBe(t('signInSubmit'));
  });

  it('a refusal to send a code is shown as a sentence and the dialog stays on the e-mail step', async () => {
    const view = await open({ [CODE]: refused({ error: NO_SUCH_ADDRESS }) });
    await view.user.type(email(), EMAIL);
    await view.user.click(submit());
    await waitFor(() => expect(error().textContent).toBe(NO_SUCH_ADDRESS_SAID));
    expect(queryElement('.sign-in__input--code')).toBeNull();
  });

  it('too many codes asked for says to wait a while', async () => {
    const view = await open({ [CODE]: refused({ error: 'x', code: 'too_many_requests' }, 429) });
    await view.user.type(email(), EMAIL);
    await view.user.click(submit());
    await waitFor(() => expect(error().textContent).toBe(t('signInTooMany')));
    expect(error()).toBeVisible();
  });

  it('a repository that does not answer is said not to respond', async () => {
    const view = await open({ [CODE]: new Error('down') });
    await view.user.type(email(), EMAIL);
    await view.user.click(submit());
    await waitFor(() => expect(error().textContent).toBe(t('notRespondingShort')));
  });

  it('signing in sends the address, the e-mail and the code, answers true and closes', async () => {
    const view = await open({ [CODE]: ok({}), [SESSION]: ACCOUNT });
    await reachCode(view);
    await view.user.type(code(), ` ${SIGN_IN_CODE} `);
    await view.user.click(submit());
    await answered('true');

    expect(posted(view.http, '/session')[0]?.body)
      .toEqual({ repository: REPO.address, email: EMAIL, code: SIGN_IN_CODE });

    expect(queryElement('.dialog.sign-in')).toBeNull();
  });

  it('a sign-in reads the messages of the repositories again, a cancelled one does not', async () => {
    const view = await open({ [CODE]: ok({}), [SESSION]: ACCOUNT });
    const messages = () => view.http.calls.filter((call) => call.path === '/api/messages').length;
    await waitFor(() => expect(messages()).toBe(1));
    await view.user.click(cancel());
    await answered('false');
    expect(messages()).toBe(1);
    await view.user.click(ask());
    await signInWith(view);
    await answered('true');
    await waitFor(() => expect(messages()).toBe(2));
  });

  it('with no code typed nothing is sent and the code field gets the focus', async () => {
    const view = await open({ [CODE]: ok({}) });
    await reachCode(view);
    await view.user.click(submit());
    expect(posted(view.http, '/session')).toEqual([]);
    expect(code()).toHaveFocus();
  });

  it('a refused code says it is not right and lets the person try again', async () => {
    const view = await open({
      [CODE]: ok({}), [SESSION]: refused({ error: 'x', code: 'wrong_code' }, 401),
    });

    await signInWith(view, WRONG_CODE);

    await waitFor(() => expect(error().textContent).toBe(t('signInWrongCode')));
    expect(dialog()).toBeInTheDocument();
    expect(code()).toHaveValue(WRONG_CODE);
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

    await signInWith(view);
    const name = await findElement('.sign-in__input--name');
    expect(name).toHaveFocus();
    expect(getElement('.sign-in__first--name .sign-in__hint')).toBeVisible();
    expect(getElement('.sign-in__first--name .sign-in__hint').textContent).toBe(t('signInNeedName'));
    expect(queryElement('.sign-in__error')).toBeNull();
    await view.user.type(name, ` ${NAME} `);
    await view.user.click(submit());
    await answered('true');

    expect(posted(view.http, '/session')[1]?.body).toEqual({
      repository: REPO.address, email: EMAIL, code: SIGN_IN_CODE, name: NAME,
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

    await signInWith(view);
    const box = await findElement('.sign-in__checkbox');
    expect(box).toHaveFocus();
    const [need, advice] = allElements('.sign-in__first--consent .sign-in__hint');
    expect(need).toBeVisible();
    expect(need?.textContent).toBe(t('signInNeedConsent'));
    expect(advice).toBeVisible();
    expect(advice?.textContent).toBe(t('signInConsentHint'));
    await view.user.click(box);
    await view.user.click(submit());
    await answered('true');

    expect(posted(view.http, '/session')[1]?.body).toEqual({
      repository: REPO.address, email: EMAIL, code: SIGN_IN_CODE, consent: true,
    });
  });

  it('a name asked for and left empty is complained of and nothing is sent', async () => {
    const view = await open({
      [CODE]: ok({}), [SESSION]: refused({ error: 'n', code: 'name_required', need: 'name' }),
    });

    await signInWith(view);
    await findElement('.sign-in__input--name');
    await view.user.click(submit());
    expect(error().textContent).toBe(t('signInNameMissing'));
    expect(getElement('.sign-in__input--name')).toHaveFocus();
    expect(posted(view.http, '/session')).toHaveLength(1);
  });

  it('a consent asked for and not ticked is complained of and nothing is sent', async () => {
    const view = await open({
      [CODE]: ok({}), [SESSION]: refused({ error: 'c', code: 'consent_required', need: 'consent' }),
    });

    await signInWith(view);
    await findElement('.sign-in__checkbox');
    await view.user.click(submit());
    expect(error().textContent).toBe(t('signInConsentMissing'));
    expect(getElement('.sign-in__checkbox')).toHaveFocus();
    expect(posted(view.http, '/session')).toHaveLength(1);
  });

  it('a new code is asked for with the same e-mail, the typed code cleared and the code focused', async () => {
    const view = await open({ [CODE]: ok({}) });
    await reachCode(view);
    await view.user.type(code(), '111');
    await view.user.click(newCode());
    await waitFor(() => expect(posted(view.http, '/code')).toHaveLength(2));
    await waitFor(() => expect(code()).toHaveValue(''));
    expect(code()).toHaveFocus();

    expect(posted(view.http, '/code')[1]?.body).toEqual({ repository: REPO.address, email: EMAIL });
  });

  it('another address goes back to the e-mail with the code, the error and the first-sign-in fields gone', async () => {
    const view = await open({
      [CODE]: ok({}), [SESSION]: refused({ error: 'n', code: 'name_required', need: 'name' }),
    });

    await signInWith(view);
    await findElement('.sign-in__input--name');
    await view.user.click(otherAddress());
    expect(queryElement('.sign-in__input--code')).toBeNull();
    expect(queryElement('.sign-in__input--name')).toBeNull();
    expect(email()).not.toHaveAttribute('readonly');
    expect(email()).toHaveFocus();
    expect(queryElement('.sign-in__new-code')).toBeNull();
    await view.user.click(submit());
    expect(await findElement('.sign-in__input--code')).toHaveValue('');
  });

  it('while a request is out every button is disabled and Escape does not cancel', async () => {
    const held = deferred<RawAnswer>();
    const view = await open({ [CODE]: ok({}), [SESSION]: () => held.promise });
    await signInWith(view);

    [submit(), newCode(), otherAddress(), cancel()].forEach((button) => {
      expect(button).toBeDisabled();
    });

    await view.user.keyboard('{Escape}');
    expect(dialog()).toBeInTheDocument();
    held.resolve(ACCOUNT);
    await answered('true');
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

    const spinners = () => allElements('.spinner').map((each) => each.parentElement);

    await view.user.type(email(), EMAIL);
    await view.user.click(submit());
    expect(spinners()).toEqual([submit()]);
    first.resolve(ok({}));
    await findElement('.sign-in__input--code');
    expect(spinners()).toEqual([]);
    await view.user.click(newCode());
    expect(spinners()).toEqual([newCode()]);
    again.resolve(ok({}));
    await waitFor(() => expect(spinners()).toEqual([]));
    await view.user.type(code(), SIGN_IN_CODE);
    await view.user.click(submit());
    expect(spinners()).toEqual([submit()]);
    session.resolve(ACCOUNT);
    await answered('true');
  });

  it('pressing Enter twice while the first is out sends one request', async () => {
    const held = deferred<RawAnswer>();
    const view = await open({ [CODE]: () => held.promise });
    await view.user.type(email(), `${EMAIL}{Enter}{Enter}`);
    expect(posted(view.http, '/code')).toHaveLength(1);
    held.resolve(ok({}));
    await findElement('.sign-in__input--code');
  });

  it('cancelling answers false and the dialog goes', async () => {
    const { user } = await open();
    await user.click(cancel());
    await answered('false');
    expect(queryElement('.dialog.sign-in')).toBeNull();
  });

  it('Escape cancels and answers false', async () => {
    const { user } = await open();
    await user.keyboard('{Escape}');
    await answered('false');
  });

  it('nothing typed outlives the dialog', async () => {
    const view = await open({ [CODE]: ok({}) });
    await view.user.type(email(), EMAIL);
    await view.user.click(cancel());
    await view.user.click(ask());
    expect(email()).toHaveValue('');
  });

  it('asking while it is already open answers false at once and leaves the dialog as it is', async () => {
    const Twice = () => {
      const { ask: askSignIn } = useSignIn();
      const [second, setSecond] = useState('');

      return (
        <div>
          <button
            type="button"
            className="probe__first"
            onClick={() => {
              askSignIn(REPO).catch(reportBug);
            }}
          >
            first
          </button>
          <button
            type="button"
            className="probe__second"
            onClick={() => {
              askSignIn(REPO).then((signedIn) => setSecond(String(signedIn))).catch(reportBug);
            }}
          >
            second
          </button>
          <p className="probe__answer">{second}</p>
        </div>
      );
    };

    const http = fakeHttp({ [LIST]: ok({ repositories: [] }) });
    const view = renderApp(<Twice />, { http, state: appState() });
    await view.user.click(getElement('.probe__first'));
    await view.user.type(email(), 'o@e');
    await view.user.click(getElement('.probe__second'));
    await answered('false');
    expect(email()).toHaveValue('o@e');
  });

  it('opens over another dialog and Escape cancels only the sign-in', async () => {
    const onCancel = vi.fn();

    const Both = () => {
      const { ask: askSignIn } = useSignIn();
      const [signedIn, setSignedIn] = useState('');

      return (
        <div>
          <Dialog title="Other" className="probe__other" onCancel={onCancel}>
            <button
              type="button"
              className="probe__ask"
              onClick={() => {
                askSignIn(REPO).then((result) => setSignedIn(String(result))).catch(reportBug);
              }}
            >
              ask
            </button>
          </Dialog>
          <p className="probe__answer">{signedIn}</p>
        </div>
      );
    };

    const http = fakeHttp({ [LIST]: ok({ repositories: [] }) });
    const view = renderApp(<Both />, { http, state: appState() });
    await view.user.click(ask());
    expect(allElements('.dialog')).toHaveLength(2);
    expect(email()).toHaveFocus();
    await view.user.keyboard('{Escape}');
    await answered('false');
    expect(onCancel).not.toHaveBeenCalled();
    expect(getElement('.dialog.probe__other')).toBeInTheDocument();
  });

  it('an answer that arrives after the dialog was cancelled does not answer the next question', async () => {
    const held = deferred<RawAnswer>();
    const view = await open({ [CODE]: ok({}), [SESSION]: () => held.promise });
    await signInWith(view);
    act(() => dialogStack.cancelAll());
    await answered('false');
    await view.user.click(ask());
    expect(email()).toBeInTheDocument();

    await act(async () => {
      held.resolve(ACCOUNT);

      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    });

    expect(dialog()).toBeInTheDocument();
    expect(answer()).not.toBe('true');
  });

  it('asking again right after an answer opens a fresh dialog on the e-mail step', async () => {
    const view = await open({ [CODE]: ok({}) });
    await reachCode(view);
    await view.user.click(cancel());
    await view.user.click(ask());
    expect(email()).toHaveValue('');
    expect(email()).not.toHaveAttribute('readonly');
    expect(queryElement('.sign-in__input--code')).toBeNull();
    expect(submit().textContent).toBe(t('signInSendCode'));
  });

  it('a provider that goes away while a question is open answers false', async () => {
    let signedInAnswer: boolean | undefined;

    const Asker = () => {
      const { ask: askSignIn } = useSignIn();

      return (
        <button
          type="button"
          className="probe__ask"
          onClick={() => {
            askSignIn(REPO).then((signedIn) => {
              signedInAnswer = signedIn;
            }).catch(reportBug);
          }}
        >
          ask
        </button>
      );
    };

    const http = fakeHttp({ [LIST]: ok({ repositories: [] }) });
    const view = renderApp(<Asker />, { http, state: appState() });
    await view.user.click(ask());
    view.unmount();
    await waitFor(() => expect(signedInAnswer).toBe(false));
  });

  it('a sign-in the repository does not answer is said not to respond', async () => {
    const view = await open({ [CODE]: ok({}), [SESSION]: new Error('down') });
    await signInWith(view);
    await waitFor(() => expect(error().textContent).toBe(t('notRespondingShort')));
    expect(dialog()).toBeInTheDocument();
  });

  describe('the rules of the repository', () => {
    const ROUTES = { [CODE]: ok({}), [SESSION]: ACCOUNT };
    const link = () => getElement('.sign-in__rules-link', getElement('.sign-in__repository'));
    const box = () => getElement<HTMLInputElement>('.sign-in__rules-checkbox');

    it('a repository of 1.1 shows the link to its rules beside its name, which opens them in the browser', async () => {
      const openUrl = vi.fn(async () => {});
      const { user } = await open({ ...ROUTES, [LIST]: listing('1.1') }, { open_url: openUrl });
      await findElement('.sign-in__rules-link');
      await user.click(link());
      expect(openUrl).toHaveBeenCalledWith(RULES_PAGE);
    });

    it('a repository of 1.0 has no link, no box, and a sign-in as ever', async () => {
      const view = await open({ ...ROUTES, [LIST]: listing('1.0') });
      await reachCode(view);
      expect(queryElement('.sign-in__rules-link')).toBeNull();
      expect(queryElement('.sign-in__rules')).toBeNull();
      await view.user.type(code(), SIGN_IN_CODE);
      await view.user.click(submit());
      await answered('true');

      expect(posted(view.http, '/session')[0]?.body)
        .toEqual({ repository: REPO.address, email: EMAIL, code: SIGN_IN_CODE });
    });

    it('a repository whose protocol is not known has neither', async () => {
      const view = await open({ ...ROUTES, [LIST]: listing(null) });
      await reachCode(view);
      expect(queryElement('.sign-in__rules-link')).toBeNull();
      expect(queryElement('.sign-in__rules')).toBeNull();
    });

    it('the box is asked for with the code, unticked, and the link stands beside it', async () => {
      const view = await open({ ...ROUTES, [LIST]: listing('1.1') });
      await reachCode(view);
      expect(box()).not.toBeChecked();
      expect(box()).toHaveAccessibleName(t('signInRulesConfirm', { name: REPO.name }));
      expect(getElement('.sign-in__rules-link', getElement('.sign-in__rules'))).toBeVisible();
    });

    it('without the box ticked nothing is sent: the box is complained of and gets the focus', async () => {
      const view = await open({ ...ROUTES, [LIST]: listing('1.1') });
      await signInWith(view);
      expect(error().textContent).toBe(t('signInRulesMissing'));
      expect(box()).toHaveFocus();
      expect(posted(view.http, '/session')).toEqual([]);
    });

    it('with the box ticked the sign-in is sent with rules true', async () => {
      const view = await open({ ...ROUTES, [LIST]: listing('1.1') });
      await reachCode(view);
      await view.user.type(code(), SIGN_IN_CODE);
      await view.user.click(box());
      await view.user.click(submit());
      await answered('true');

      expect(posted(view.http, '/session')[0]?.body).toEqual({
        repository: REPO.address, email: EMAIL, code: SIGN_IN_CODE, rules: true,
      });
    });

    it('a later sign-in asks again: the box is not remembered between sign-ins', async () => {
      const view = await open({ ...ROUTES, [LIST]: listing('1.1') });
      await reachCode(view);
      await view.user.type(code(), SIGN_IN_CODE);
      await view.user.click(box());
      await view.user.click(submit());
      await answered('true');
      await view.user.click(ask());
      await reachCode(view);
      expect(box()).not.toBeChecked();
      expect(queryElement('.sign-in__checkbox')).toBeNull();
      await view.user.type(code(), SIGN_IN_CODE);
      await view.user.click(submit());
      expect(error().textContent).toBe(t('signInRulesMissing'));
      expect(posted(view.http, '/session')).toHaveLength(1);
    });

    it('going back to another address unticks the box', async () => {
      const view = await open({ ...ROUTES, [LIST]: listing('1.1') });
      await reachCode(view);
      await view.user.click(box());
      await view.user.click(otherAddress());
      await view.user.click(submit());
      await findElement('.sign-in__input--code');
      expect(box()).not.toBeChecked();
    });

    it('a first sign-in sends rules with the name and the consent it is asked for', async () => {
      let attempt = 0;

      const view = await open({
        ...ROUTES,
        [LIST]: listing('1.1'),
        [SESSION]: () => {
          attempt += 1;

          if (attempt === 1) {
            return refused({ error: 'n', code: 'name_required', need: 'name' });
          }

          return attempt === 2
            ? refused({ error: 'c', code: 'consent_required', need: 'consent' }) : ACCOUNT;
        },
      });

      await reachCode(view);
      await view.user.type(code(), SIGN_IN_CODE);
      await view.user.click(box());
      await view.user.click(submit());
      await view.user.type(await findElement('.sign-in__input--name'), NAME);
      await view.user.click(submit());
      await view.user.click(await findElement('.sign-in__checkbox'));
      await view.user.click(submit());
      await answered('true');

      expect(posted(view.http, '/session').map((call) => call.body)).toEqual([
        {
          repository: REPO.address, email: EMAIL, code: SIGN_IN_CODE, rules: true,
        },
        {
          repository: REPO.address, email: EMAIL, code: SIGN_IN_CODE, name: NAME, rules: true,
        },
        {
          repository: REPO.address,
          email: EMAIL,
          code: SIGN_IN_CODE,
          name: NAME,
          consent: true,
          rules: true,
        },
      ]);
    });

    it('a repository upgraded to 1.1 shows its rules once the code is sent, without being added again', async () => {
      let sent = false;

      const view = await open({
        [CODE]: () => {
          sent = true;

          return ok({});
        },
        [LIST]: () => listing(sent ? '1.1' : '1.0'),
      });

      await reachCode(view);
      expect(box()).toBeVisible();
      expect(link()).toBeVisible();
    });
  });
});
