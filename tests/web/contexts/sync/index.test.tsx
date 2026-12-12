import {
  act, fireEvent, render, waitFor,
} from '@testing-library/preact';
import { render as draw } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import type { Repository } from '@typings/repository';
import { RefusalCode } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import { useEditing } from '@contexts/editing';
import {
  SyncAction, SyncProvider, useSync, useSyncView,
} from '@contexts/sync';
import type { Publisher } from '@typings/sync-context';
import { payload } from '../../support/books';
import deferred from '../../support/deferred';
import { findElement, getElement, queryElement } from '../../support/elements';
import FakeHandle from '../../support/fake-handle';
import { type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { findProbeReading, probeReading } from '../../support/probe-reading';
import { registers } from '../../support/registers';
import { press } from '../../support/review-probe';
import { LOCAL, linked } from '../../support/sync-views';
import flush from '../../support/flush';
import { t, tc } from '../../support/words';

const NOT_RESPONDING = t('notRespondingShort');
const SEPARATOR = ' · ';
const LINKED = 'linked 2 in, 0 changes';
const LINKED_UNCHECKED = 'linked - in, 0 changes';
const SIGN_IN_REFUSAL = 'Sign in';
const BUSY = 'The repository is busy';
const STILL_LINKED = 'Still linked.';
const UNREADABLE = 'Settings unreadable.';
const GONE = 'It is gone';
const REFUSAL = 'Refused';
const SAVE_REFUSAL = 'Not allowed';
const SAVE_REFUSAL_SAID = 'Not allowed.';
const SYNC = 'GET /api/books/a/sync';
const CHECK = 'POST /api/books/a/sync/check';
const PULL = 'POST /api/books/a/pull';
const PUSH = 'POST /api/books/a/push';
const REPOSITORIES = 'GET /api/repositories';

const EXAMPLE: Repository = {
  address: 'https://ged.example.org', name: 'Example Repository', builtIn: true, account: null,
};

const LISTED: readonly Repository[] = [EXAMPLE];

const refused = (code: string, error: string, more: object = {}): RawAnswer => ({
  status: 422, payload: { code, error, ...more },
});

const PULLED = (updated: number) => ok(linked({
  pulled: { updated, conflicts: 0, statusReset: [] },
}));

const SIGNED_OUT = ok(linked({ signedIn: false }));
const results: { last: string; ran: string } = { last: '-', ran: '-' };
const publisher: { run: Publisher | null } = { run: null };

const Act = ({ name, run }: { name: string; run: () => unknown }) => (
  <button
    type="button"
    onClick={() => {
      run();
    }}
  >
    {name}
  </button>
);

const viewText = (view: SyncView | null): string => {
  if (!view) {
    return '-';
  }

  if (!view.repository) {
    return 'local';
  }

  return `linked ${view.incoming ?? '-'} in, ${view.changes.length} changes`;
};

const ViewProbe = () => <p>{`view alone: ${viewText(useSyncView())}`}</p>;

const SyncProbe = ({ handle }: { handle?: FakeHandle | undefined }) => {
  const sync = useSync();
  const editing = useEditing();
  const { register } = editing;
  const [pending] = useState(handle);
  useEffect(() => (pending ? register(pending) : undefined), [pending, register]);

  const answer = (promise: Promise<boolean>) => promise.then((result) => {
    results.last = String(result);
  });

  return (
    <div>
      <p>{`sync: ${viewText(sync.view)}`}</p>
      <p>{`acting: ${sync.acting ?? '-'}${sync.busy ? ' (busy)' : ''}`}</p>
      <p>{`repositories: ${sync.repositories}`}</p>
      <p>{`closed: ${sync.pause.closed ? `yes ${sync.pause.minutes ?? '-'}` : 'no'}`}</p>
      <p>{`throttled: ${sync.view?.throttled?.minutes ?? '-'}`}</p>
      <p>{`offline: ${sync.offline ? 'yes' : 'no'}`}</p>
      <p>{`unsaved: ${sync.unsaved ? 'yes' : 'no'}`}</p>
      <p>{`push asked: ${sync.requestPush}`}</p>
      <ViewProbe />
      <Act name="pull" run={() => sync.pull()} />
      <Act name="push" run={() => sync.push()} />
      <Act name="push r1" run={() => sync.push(['record:r1'])} />
      <Act name="ask push" run={() => sync.askPush()} />
      <Act name="keep local" run={() => sync.keepLocal()} />
      <Act name="publish" run={() => sync.publish()} />
      <Act name="recheck" run={() => sync.recheck()} />
      <Act name="typed" run={() => editing.typed()} />
      <Act name="sign in first" run={() => answer(sync.signInFirst())} />
      <Act name="reread a" run={() => answer(sync.reread('a'))} />
      <Act name="reread b" run={() => answer(sync.reread('b'))} />
      <Act name="register publisher" run={() => sync.setPublisher(publisher.run)} />
      <Act name="take view for a" run={() => sync.take('a', linked({ incoming: 5 }))} />
      <Act name="take view for b" run={() => sync.take('b', linked({ incoming: 6 }))} />
      <Act
        name="guarded change"
        run={() => answer(sync.guarded(SyncAction.Change, async (bookId) => {
          results.ran = bookId;
        }))}
      />
    </div>
  );
};

const Leaving = () => {
  const [here, setHere] = useState(true);

  return (
    <div>
      {here && <SyncProvider><SyncProbe /></SyncProvider>}
      <Act name="leave" run={() => setHere(false)} />
    </div>
  );
};

const mount = (routes: Readonly<Record<string, Route>> = {}, handle?: FakeHandle) => (
  mountReview(<SyncProvider><SyncProbe handle={handle} /></SyncProvider>, {
    book: registers(),
    routes: {
      [SYNC]: ok(linked()),
      [REPOSITORIES]: ok({ repositories: LISTED }),
      [CHECK]: ok(linked({ incoming: 2 })),
      ...routes,
    },
  })
);

const asked = (http: { calls: readonly { method: string; path: string }[] }) => (
  http.calls.map((call) => `${call.method} ${call.path}`)
);

const count = (http: { calls: readonly { method: string; path: string }[] }, call: string) => (
  asked(http).filter((each) => each === call).length
);

const EMAIL = 'o@example.org';
const CODE = '123456';

const SIGNING_IN = {
  'POST /api/repositories/code': ok({}),
  'POST /api/repositories/session': ok({ account: { id: 'a1', name: 'Olena', role: 'contributor' } }),
};

const signIn = async () => {
  fireEvent.input(await findElement('.sign-in__input--email'), { target: { value: EMAIL } });
  fireEvent.click(getElement('.sign-in__submit'));
  fireEvent.input(await findElement('.sign-in__input--code'), { target: { value: CODE } });
  fireEvent.click(getElement('.sign-in__rules-checkbox'));
  fireEvent.click(getElement('.sign-in__submit'));
};

const counted = (n: number, key: string) => `${n} ${tc(n, key)}`;

const PUSHED_1 = t('pushedSent', { changes: counted(1, 'change') });
const PUSHED_2 = t('pushedSent', { changes: counted(2, 'change') });

const findNoticeStarting = (words: string) => waitFor(() => {
  expect(probeReading('notice')?.startsWith(words)).toBe(true);
});

const twice = (first: RawAnswer | Error, then: RawAnswer | Error) => {
  let turns = 0;

  return () => {
    turns += 1;

    return turns === 1 ? first : then;
  };
};

describe('<SyncProvider>', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    results.last = '-';
    results.ran = '-';
    publisher.run = null;
  });

  describe('what the repository says about the open book', () => {
    it('opening a book shows what the app knows, then what the repository has that is new', async () => {
      const { http } = await mount();
      await findProbeReading('sync', LINKED);
      expect(asked(http)).toEqual(expect.arrayContaining([SYNC, REPOSITORIES, CHECK]));
    });

    it('the repositories listed are counted, for the bar to name one among several', async () => {
      const other = { ...EXAMPLE, address: 'https://b.org', builtIn: false };
      await mount({ [REPOSITORIES]: ok({ repositories: [...LISTED, other] }) });
      await findProbeReading('repositories', '2');
    });

    it('opening a local book asks no repository what is new', async () => {
      const { http } = await mount({ [SYNC]: ok(LOCAL) });
      await findProbeReading('sync', 'local');
      await flush();
      expect(asked(http)).not.toContain(CHECK);
    });

    it('opening a book its repository removed asks the repository nothing', async () => {
      const { http } = await mount({ [SYNC]: ok(linked({ bookRemoved: { note: null } })) });
      await findProbeReading('sync', LINKED_UNCHECKED);
      await flush();
      expect(asked(http)).not.toContain(CHECK);
    });

    it('opening a link that only a signed-in pull can bring up to date asks the repository nothing', async () => {
      const { http } = await mount({ [SYNC]: ok(linked({ rebaseNeedsSignIn: true })) });
      await findProbeReading('sync', LINKED_UNCHECKED);
      await flush();
      expect(asked(http)).not.toContain(CHECK);
    });

    it('a view the server refuses shows nothing of a repository', async () => {
      await mount({ [SYNC]: refused('gone', 'No such book') });
      await flush();
      expect(probeReading('sync')).toBe('-');
    });

    it('a check that fails changes nothing', async () => {
      await mount({ [CHECK]: new Error('down') });
      await findProbeReading('sync', LINKED_UNCHECKED);
      await flush();
      expect(probeReading('sync')).toBe(LINKED_UNCHECKED);
    });

    it('a check that could not reach the repository changes nothing', async () => {
      await mount({ [CHECK]: ok(linked({ incoming: 5, unreachable: true })) });
      await findProbeReading('sync', LINKED_UNCHECKED);
      await flush();
      expect(probeReading('sync')).toBe(LINKED_UNCHECKED);
    });

    it('a repository closed for a while is shown with the wait it gave', async () => {
      const payload503 = { code: RefusalCode.Unavailable, error: 'closed', details: { retryAfter: 150 } };
      await mount({ [CHECK]: { status: 503, payload: payload503 } });
      await findProbeReading('closed', 'yes 3');
    });

    it('a wait the repository asked for is kept while it lasts', async () => {
      let views = 0;

      await mount({
        [SYNC]: () => {
          views += 1;

          return ok(linked({ throttled: views === 1 ? { minutes: 4 } : null }));
        },
        [CHECK]: ok(linked()),
      });

      await findProbeReading('throttled', '4');
    });

    it('a value written counts the changes again without asking the repository', async () => {
      let views = 0;

      const { http } = await mount({
        [SYNC]: () => {
          views += 1;

          return ok(linked({
            changes: views === 1 ? [] : [{
              kind: 'edit', record: 'r1', state: 'local', key: 'record:r1',
            }],
          }));
        },
        'PUT /api/books/a/status': ok({ version: 'v2' }),
      });

      await findProbeReading('sync', LINKED);
      press('p1 done');
      await findProbeReading('sync', 'linked - in, 1 changes');
      expect(count(http, CHECK)).toBe(1);
    });

    it('a check answered after a value was written takes only what is new there from it', async () => {
      const late = deferred<RawAnswer>();
      let views = 0;

      await mount({
        [SYNC]: () => {
          views += 1;

          return ok(linked({
            changes: views === 1 ? [] : [{
              kind: 'edit', record: 'r1', state: 'local', key: 'record:r1',
            }],
          }));
        },
        [CHECK]: () => late.promise,
        'PUT /api/books/a/status': ok({ version: 'v2' }),
      });

      await findProbeReading('sync', LINKED_UNCHECKED);
      press('p1 done');
      await findProbeReading('sync', 'linked - in, 1 changes');
      await act(async () => late.resolve(ok(linked({ incoming: 3 }))));
      await findProbeReading('sync', 'linked 3 in, 1 changes');
    });

    it('a view that arrives for a book no longer open is dropped', async () => {
      const late = deferred<RawAnswer>();
      let views = 0;

      await mount({
        [SYNC]: () => {
          views += 1;

          return views === 1 ? late.promise : ok(linked());
        },
        'GET /api/books/b/sync': ok(LOCAL),
      });

      press('open b');
      await findProbeReading('sync', 'local');
      await act(async () => late.resolve(ok(linked({ incoming: 9 }))));
      await flush();
      expect(probeReading('sync')).toBe('local');
    });

    it('opening another book draws no mark of the one before until its own view arrives', async () => {
      const own = deferred<RawAnswer>();
      await mount({ 'GET /api/books/b/sync': () => own.promise });
      await findProbeReading('sync', LINKED);
      press('open b');
      await findProbeReading('book', 'b at 1');
      expect(probeReading('sync')).toBe('-');
      expect(probeReading('view alone')).toBe('-');
      await act(async () => own.resolve(ok(LOCAL)));
      await findProbeReading('sync', 'local');
    });

    it('the repository is not asked for a book whose view has not arrived', async () => {
      const own = deferred<RawAnswer>();
      const { http } = await mount({ 'GET /api/books/b/sync': () => own.promise });
      await findProbeReading('sync', LINKED);
      press('open b');
      await findProbeReading('book', 'b at 1');
      press('recheck');
      await flush();
      expect(count(http, 'POST /api/books/b/sync/check')).toBe(0);
      await act(async () => own.resolve(ok(LOCAL)));
    });

    it('a check answered after a newer view is not drawn over it', async () => {
      const late = deferred<RawAnswer>();
      let checks = 0;

      await mount({
        [CHECK]: () => {
          checks += 1;

          return checks === 1 ? late.promise : ok(linked({ incoming: 1 }));
        },
      });

      await findProbeReading('sync', LINKED_UNCHECKED);
      press('recheck');
      await findProbeReading('sync', 'linked 1 in, 0 changes');
      await act(async () => late.resolve(ok(linked({ incoming: 7 }))));
      await flush();
      expect(probeReading('sync')).toBe('linked 1 in, 0 changes');
    });

    it('a value typed in a book of a repository counts as a change to push until it is saved', async () => {
      await mount({ 'PUT /api/books/a/status': ok({ version: 'v2' }) });
      await findProbeReading('sync', LINKED);
      press('typed');
      await findProbeReading('unsaved', 'yes');
      press('p1 done');
      await findProbeReading('unsaved', 'no');
    });

    it('a value typed in a local book is not a change to push', async () => {
      await mount({ [SYNC]: ok(LOCAL) });
      await findProbeReading('sync', 'local');
      press('typed');
      await flush();
      expect(probeReading('unsaved')).toBe('no');
    });

    it('the network going away is shown, and coming back asks the repository at once', async () => {
      const { http } = await mount();
      await findProbeReading('sync', LINKED);
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

      act(() => {
        window.dispatchEvent(new Event('offline'));
      });

      expect(probeReading('offline')).toBe('yes');
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

      act(() => {
        window.dispatchEvent(new Event('online'));
      });

      expect(probeReading('offline')).toBe('no');
      await waitFor(() => expect(count(http, CHECK)).toBe(2));
    });
  });

  describe('a review page that has gone', () => {
    it('the network coming back the moment the page goes asks the repository nothing', async () => {
      const { http, container } = await mount();
      await findProbeReading('sync', LINKED);
      await waitFor(() => expect(count(http, CHECK)).toBe(1));
      draw(null, container);
      window.dispatchEvent(new Event('online'));

      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });

      expect(count(http, CHECK)).toBe(1);
    });
  });

  describe('a view taken from another part of the page', () => {
    it('a view answered elsewhere for the open book is shown at once', async () => {
      await mount();
      await findProbeReading('sync', LINKED);
      press('take view for a');
      await findProbeReading('sync', 'linked 5 in, 0 changes');
    });

    it('a view answered elsewhere for a book no longer open is dropped', async () => {
      await mount();
      await findProbeReading('sync', LINKED);
      press('take view for b');
      await flush();
      expect(probeReading('sync')).toBe(LINKED);
    });

    it('a check under way when a view is taken is not drawn over it', async () => {
      const late = deferred<RawAnswer>();
      let checks = 0;

      await mount({
        [CHECK]: () => {
          checks += 1;

          return checks === 1 ? ok(linked()) : late.promise;
        },
      });

      await findProbeReading('sync', LINKED_UNCHECKED);
      press('recheck');
      press('take view for a');
      await findProbeReading('sync', 'linked 5 in, 0 changes');
      await act(async () => late.resolve(ok(linked({ incoming: 7 }))));
      await flush();
      expect(probeReading('sync')).toBe('linked 5 in, 0 changes');
    });
  });

  describe('the view on its own', () => {
    it('the view is read on its own, as the repository says it', async () => {
      await mount();
      await findProbeReading('view alone', LINKED);
    });

    it('where no repository is followed, no view is read', () => {
      render(<ViewProbe />);
      expect(probeReading('view alone')).toBe('-');
    });
  });

  describe('the watch', () => {
    afterEach(() => vi.useRealTimers());

    it('the open book\'s repository is asked by itself after a few minutes', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { http } = await mount();
      await findProbeReading('sync', LINKED);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5 * 60_000);
      });

      await waitFor(() => expect(count(http, CHECK)).toBe(2));
    });

    it('the watch asks nothing for a book whose view has not arrived', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const own = deferred<RawAnswer>();
      const { http } = await mount({ 'GET /api/books/b/sync': () => own.promise });
      await findProbeReading('sync', LINKED);
      press('open b');
      await findProbeReading('book', 'b at 1');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(15 * 60_000);
      });

      await flush();
      expect(asked(http).filter((call) => call.includes('/sync/check'))).toEqual([CHECK]);
      await act(async () => own.resolve(ok(LOCAL)));
    });

    it('the repository is left alone while a dialog is open', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { http } = await mount();
      await findProbeReading('sync', LINKED);
      vi.spyOn(dialogStack, 'anyShown', 'get').mockReturnValue(true);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5 * 60_000);
      });

      await flush();
      expect(count(http, CHECK)).toBe(1);
    });
  });

  describe('pulling', () => {
    it('a pull reads the book again and says what it brought', async () => {
      const { http } = await mount({
        [PULL]: ok(linked({ pulled: { updated: 2, conflicts: 0, statusReset: [] } })),
      });

      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('notice', t('pulled', { records: counted(2, 'record') }));
      expect(count(http, 'GET /api/books/a')).toBe(2);
      expect(probeReading('locked')).toBe('no');
    });

    it('a pull reads the messages of the repositories again', async () => {
      const { http } = await mount({
        [PULL]: ok(linked({ pulled: { updated: 0, conflicts: 0, statusReset: [] } })),
      });

      const messages = () => http.calls.filter((call) => call.path === '/api/messages').length;
      await findProbeReading('sync', LINKED);
      await waitFor(() => expect(messages()).toBe(1));
      press('pull');
      await findProbeReading('notice', t('pulledNothing'));
      await waitFor(() => expect(messages()).toBe(2));
    });

    it('a pull saves the values typed first', async () => {
      const handle = new FakeHandle(0, 'fields.father', 'Petro', 'Pavlo');

      const { http } = await mount({
        [PULL]: ok(linked({ pulled: { updated: 0, conflicts: 0, statusReset: [] } })),
        'PUT /api/books/a': ok({ version: 'v2' }),
      }, handle);

      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('notice', t('pulledNothing'));
      expect(asked(http).indexOf('PUT /api/books/a')).toBeLessThan(asked(http).indexOf(PULL));
    });

    it('a pull holds the transcript until the book is read again', async () => {
      const late = deferred<RawAnswer>();
      await mount({ [PULL]: () => late.promise });
      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('locked', 'yes');
      expect(probeReading('acting')).toBe('pull (busy)');
      await act(async () => late.resolve(PULLED(1)));
      await findProbeReading('locked', 'no');
      expect(probeReading('acting')).toBe('-');
    });

    it('a pull while the server does not answer unlocks the transcript', async () => {
      await mount({ [PULL]: new Error('down') });
      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('notice', `${NOT_RESPONDING} (error)`);
      expect(probeReading('locked')).toBe('no');
    });

    it('a pull the repository refuses says why, unlocks the transcript and reads nothing again', async () => {
      const { http } = await mount({ [PULL]: refused('behind', BUSY) });
      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('notice', `${t('pullFailed', { reason: BUSY })} (error)`);
      expect(probeReading('locked')).toBe('no');
      expect(count(http, 'GET /api/books/a')).toBe(1);
    });

    it('a pull refused while the repository is closed says so and shows it closed', async () => {
      await mount({ [PULL]: { status: 503, payload: { code: RefusalCode.Unavailable, error: 'closed' } } });
      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('notice', `${t('pullFailed', { reason: t('closedReason') })} (error)`);
      expect(probeReading('closed')).toBe('yes -');
    });

    it('a bug during a pull unlocks the transcript and is reported', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});

      await mount({
        [PULL]: () => {
          throw new Error('a bug');
        },
      });

      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('notice', `${NOT_RESPONDING} (error)`);
      expect(probeReading('locked')).toBe('no');
      expect(error).toHaveBeenCalled();
    });

    it('a pull that needs a sign-in is not made again when the sign-in is turned down', async () => {
      const { http } = await mount({ [PULL]: refused(RefusalCode.SignInNeeded, SIGN_IN_REFUSAL) });
      await findProbeReading('sync', LINKED);
      press('pull');
      fireEvent.click(await findElement('.sign-in__cancel'));
      await findProbeReading('locked', 'no');
      expect(count(http, PULL)).toBe(1);
      expect(probeReading('notice')).toBe('-');
    });

    it('a pull that needs a sign-in, answered after another book was opened, asks for no sign-in', async () => {
      const late = deferred<RawAnswer>();

      await mount({
        [PULL]: () => late.promise,
        'GET /api/books/b/sync': ok(LOCAL),
      });

      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('locked', 'yes');
      press('open b');
      await findProbeReading('book', 'b at 1');
      await act(async () => late.resolve(refused(RefusalCode.SignInNeeded, SIGN_IN_REFUSAL)));
      await flush();
      expect(queryElement('.dialog')).toBeNull();
    });

    it('a push that needs a sign-in, answered after another book was opened, asks for no sign-in', async () => {
      const late = deferred<RawAnswer>();

      await mount({
        [PUSH]: () => late.promise,
        'GET /api/books/b/sync': ok(LOCAL),
      });

      await findProbeReading('sync', LINKED);
      press('push');
      await findProbeReading('locked', 'yes');
      press('open b');
      await findProbeReading('book', 'b at 1');
      await act(async () => late.resolve(refused(RefusalCode.SignInNeeded, SIGN_IN_REFUSAL)));
      await flush();
      expect(queryElement('.dialog')).toBeNull();
    });

    it('a pull that needs a sign-in pulls again once signed in, and says what it brought', async () => {
      const { http } = await mount({
        [PULL]: twice(refused(RefusalCode.SignInNeeded, SIGN_IN_REFUSAL), PULLED(2)),
        ...SIGNING_IN,
      });

      await findProbeReading('sync', LINKED);
      press('pull');
      await signIn();
      await findProbeReading('notice', t('pulled', { records: counted(2, 'record') }));
      expect(count(http, PULL)).toBe(2);
    });

    it('a pull answered after another book was opened is dropped', async () => {
      const late = deferred<RawAnswer>();

      const { http } = await mount({
        [PULL]: () => late.promise,
        'GET /api/books/b/sync': ok(LOCAL),
      });

      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('locked', 'yes');
      press('open b');
      await findProbeReading('book', 'b at 1');
      await act(async () => late.resolve(PULLED(4)));
      await flush();
      expect(probeReading('notice')).toBe('-');
      expect(count(http, 'GET /api/books/a')).toBe(1);
    });
  });

  describe('pushing', () => {
    it('a push that applied changes reads the book again and says what went', async () => {
      const { http } = await mount({
        [PUSH]: ok(linked({
          pushed: {
            sent: 2, applied: 1, refused: [], withdrawn: 0, needsPull: false,
          },
        })),
      });

      await findProbeReading('sync', LINKED);
      press('push');
      await findNoticeStarting(PUSHED_2);
      expect(count(http, 'GET /api/books/a')).toBe(2);
    });

    it('a push that applied nothing and wrote nothing does not read the book again', async () => {
      const { http } = await mount({
        [PUSH]: ok(linked({
          pushed: {
            sent: 1, refused: [], withdrawn: 0, needsPull: false,
          },
        })),
      });

      await findProbeReading('sync', LINKED);
      press('push');
      await findNoticeStarting(PUSHED_1);
      expect(count(http, 'GET /api/books/a')).toBe(1);
    });

    it('a push whose pull after it wrote the book reads the book again even when nothing went in at once', async () => {
      const { http } = await mount({
        [PUSH]: ok(linked({
          pushed: {
            sent: 1, refused: [], withdrawn: 0, needsPull: false, reread: true,
          },
        })),
      });

      await findProbeReading('sync', LINKED);
      press('push');
      await findNoticeStarting(PUSHED_1);
      await waitFor(() => expect(count(http, 'GET /api/books/a')).toBe(2));
    });

    it('a push that needs a sign-in pushes again once signed in', async () => {
      const pushed = ok(linked({
        pushed: {
          sent: 2, applied: 1, refused: [], withdrawn: 0, needsPull: false,
        },
      }));

      const { http } = await mount({
        [PUSH]: twice(refused(RefusalCode.SignInNeeded, SIGN_IN_REFUSAL), pushed),
        ...SIGNING_IN,
      });

      await findProbeReading('sync', LINKED);
      press('push');
      await signIn();
      await findNoticeStarting(PUSHED_2);
      expect(count(http, PUSH)).toBe(2);
    });

    it('a push the server does not answer says it is not responding and unlocks', async () => {
      await mount({ [PUSH]: new Error('down') });
      await findProbeReading('sync', LINKED);
      press('push');
      await findProbeReading('notice', `${NOT_RESPONDING} (error)`);
      expect(probeReading('locked')).toBe('no');
    });

    it('a push of chosen changes sends only those', async () => {
      const { http } = await mount({
        [PUSH]: ok(linked({
          pushed: {
            sent: 1, refused: [], withdrawn: 0, needsPull: false,
          },
        })),
      });

      await findProbeReading('sync', LINKED);
      press('push r1');
      await findNoticeStarting(PUSHED_1);
      expect(http.calls.find((call) => `${call.method} ${call.path}` === PUSH)?.body).toEqual({ only: ['record:r1'] });
    });

    it('a push refused reads the book again and says why, after what the pull it made first brought', async () => {
      const { http } = await mount({
        [PUSH]: refused('behind', REFUSAL, { pulledFirst: { updated: 1, conflicts: 0, statusReset: [] } }),
      });

      await findProbeReading('sync', LINKED);
      press('push');

      await findProbeReading('notice', [
        t('pulled', { records: counted(1, 'record') }),
        `${t('pushFailed', { reason: REFUSAL })} (error)`,
      ].join(SEPARATOR));

      expect(count(http, 'GET /api/books/a')).toBe(2);
    });

    it('a push whose sign-in is turned down reads the book again when it wrote it first', async () => {
      const { http } = await mount({
        [PUSH]: refused(RefusalCode.SignInNeeded, SIGN_IN_REFUSAL, { reread: true }),
      });

      await findProbeReading('sync', LINKED);
      press('push');
      fireEvent.click(await findElement('.sign-in__cancel'));
      await waitFor(() => expect(count(http, 'GET /api/books/a')).toBe(2));
      expect(count(http, PUSH)).toBe(1);
    });
  });

  describe('Push pressed', () => {
    it('Push pressed while signed in asks for the push', async () => {
      await mount();
      await findProbeReading('sync', LINKED);
      press('ask push');
      await findProbeReading('push asked', '1');
    });

    it('Push pressed while signed out asks for the push only once signed in', async () => {
      await mount({ [SYNC]: SIGNED_OUT, [CHECK]: SIGNED_OUT });
      await findProbeReading('sync', LINKED_UNCHECKED);
      press('ask push');
      fireEvent.click(await findElement('.sign-in__cancel'));
      await flush();
      expect(probeReading('push asked')).toBe('0');
    });

    it('signing in first is not asked for a book that is signed in already', async () => {
      await mount();
      await findProbeReading('sync', LINKED);
      press('sign in first');
      await waitFor(() => expect(results.last).toBe('true'));
      expect(queryElement('.dialog')).toBeNull();
    });

    it('signing in first is not asked for a book of no repository', async () => {
      await mount({ [SYNC]: ok(LOCAL) });
      await findProbeReading('sync', 'local');
      press('sign in first');
      await waitFor(() => expect(results.last).toBe('true'));
      expect(queryElement('.dialog')).toBeNull();
    });

    it('signing in first is turned down when the sign-in is', async () => {
      await mount({ [SYNC]: SIGNED_OUT, [CHECK]: SIGNED_OUT });
      await findProbeReading('sync', LINKED_UNCHECKED);
      press('sign in first');
      fireEvent.click(await findElement('.sign-in__cancel'));
      await waitFor(() => expect(results.last).toBe('false'));
    });
  });

  describe('a book its repository removed', () => {
    const REMOVED = ok(linked({ bookRemoved: { note: null } }));

    it('keeping it as a local book lists the books and reads it again', async () => {
      const { http } = await mount({
        [SYNC]: REMOVED,
        'POST /api/books/a/sync/unlink': ok(LOCAL),
      });

      await findProbeReading('sync', LINKED_UNCHECKED);
      press('keep local');
      await findProbeReading('notice', t('keptLocal'));
      expect(count(http, 'GET /api/books')).toBe(2);
      expect(count(http, 'GET /api/books/a')).toBe(2);
    });

    it('keeping a book local that the server refuses says why and reads nothing again', async () => {
      const { http } = await mount({
        [SYNC]: REMOVED,
        'POST /api/books/a/sync/unlink': { status: 422, payload: { error: STILL_LINKED } },
      });

      await findProbeReading('sync', LINKED_UNCHECKED);
      press('keep local');
      await findProbeReading('notice', `${t('keepLocalFailed', { reason: STILL_LINKED })} (error)`);
      expect(count(http, 'GET /api/books/a')).toBe(1);
      expect(probeReading('locked')).toBe('no');
    });

    it('a book still of its repository is not kept as a local one', async () => {
      const { http } = await mount();
      await findProbeReading('sync', LINKED);
      press('keep local');
      await flush();
      expect(asked(http)).not.toContain('POST /api/books/a/sync/unlink');
    });
  });

  describe('publishing', () => {
    it('publishing with nothing to ask asks nothing of the server', async () => {
      const { http } = await mount({ [SYNC]: ok(LOCAL) });
      await findProbeReading('sync', 'local');
      const before = http.calls.length;
      press('publish');
      await flush();
      expect(http.calls.length).toBe(before);
      expect(probeReading('locked')).toBe('no');
    });

    it('publishing asks with the book and the repositories, then reads the list and the book again', async () => {
      const seen: string[] = [];

      publisher.run = async (bookId, listed) => {
        seen.push(`${bookId} ${listed.length}`);

        return linked({ published: { id: 'b1', finished: true } });
      };

      const { http } = await mount({ [SYNC]: ok(LOCAL) });
      await findProbeReading('sync', 'local');
      press('register publisher');
      press('publish');
      await findProbeReading('notice', t('published', { repository: EXAMPLE.name }));
      expect(seen).toEqual(['a 1']);
      expect(count(http, 'GET /api/books')).toBe(2);
      expect(count(http, 'GET /api/books/a')).toBe(2);
    });

    it('publishing while the repositories cannot be listed says why and asks nothing more', async () => {
      let publishers = 0;

      publisher.run = async () => {
        publishers += 1;

        return null;
      };

      const { http } = await mount({
        [SYNC]: ok(LOCAL),
        [REPOSITORIES]: twice(
          ok({ repositories: LISTED }),
          { status: 500, payload: { error: UNREADABLE } },
        ),
      });

      await findProbeReading('sync', 'local');
      press('register publisher');
      press('publish');
      await findProbeReading('notice', `${t('publishFailed', { reason: UNREADABLE })} (error)`);
      expect(publishers).toBe(0);
      expect(count(http, 'GET /api/books/a')).toBe(1);
      expect(probeReading('locked')).toBe('no');
    });

    it('publishing turned down reads nothing again', async () => {
      publisher.run = async () => null;
      const { http } = await mount({ [SYNC]: ok(LOCAL) });
      await findProbeReading('sync', 'local');
      press('register publisher');
      press('publish');
      await waitFor(() => expect(count(http, REPOSITORIES)).toBe(2));
      await flush();
      expect(count(http, 'GET /api/books/a')).toBe(1);
      expect(probeReading('locked')).toBe('no');
    });

    it('a book of a repository is not published', async () => {
      publisher.run = vi.fn(async () => null);
      await mount();
      await findProbeReading('sync', LINKED);
      press('register publisher');
      press('publish');
      await flush();
      expect(publisher.run).not.toHaveBeenCalled();
    });
  });

  describe('reading the book again', () => {
    it('the open book is read again at the selected record', async () => {
      const { http } = await mount();
      await findProbeReading('sync', LINKED);
      press('select r2');
      press('reread a');
      await waitFor(() => expect(results.last).toBe('true'));
      expect(count(http, 'GET /api/books/a')).toBe(2);
      expect(probeReading('record')).toBe('r2');
    });

    it('a book that is not the open one is not read again', async () => {
      const { http } = await mount();
      await findProbeReading('sync', LINKED);
      press('reread b');
      await waitFor(() => expect(results.last).toBe('false'));
      expect(asked(http)).not.toContain('GET /api/books/b');
    });

    it('a book the server will not send again says why', async () => {
      let reads = 0;

      await mount({
        'GET /api/books/a': () => {
          reads += 1;

          return reads === 1 ? ok(payload(registers())) : refused('gone', GONE);
        },
      });

      await findProbeReading('sync', LINKED);
      press('reread a');
      await waitFor(() => expect(results.last).toBe('false'));
      expect(probeReading('notice')).toBe(`${t('cannotOpen', { name: 'a', reason: GONE })} (error)`);
    });
  });

  describe('an action that reads the book again', () => {
    it('an action runs for the open book', async () => {
      await mount();
      await findProbeReading('sync', LINKED);
      press('guarded change');
      await waitFor(() => expect(results.last).toBe('true'));
      expect(results.ran).toBe('a');
    });

    it('an action under way when the page is left releases the transcript and applies nothing', async () => {
      const late = deferred<RawAnswer>();

      const { http } = await mountReview(<Leaving />, {
        book: registers(),
        routes: {
          [SYNC]: ok(linked()),
          [REPOSITORIES]: ok({ repositories: LISTED }),
          [CHECK]: ok(linked({ incoming: 2 })),
          [PULL]: () => late.promise,
        },
      });

      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('locked', 'yes');
      press('leave');
      await act(async () => late.resolve(PULLED(4)));
      await flush();
      expect(probeReading('locked')).toBe('no');
      expect(probeReading('notice')).toBe('-');
      expect(count(http, 'GET /api/books/a')).toBe(1);
    });

    it('an action does not run when a value typed cannot be saved, and says why', async () => {
      const handle = new FakeHandle(0, 'fields.father', 'Petro', 'Pavlo');
      await mount({ 'PUT /api/books/a': refused('bad', SAVE_REFUSAL) }, handle);
      await findProbeReading('sync', LINKED);
      press('guarded change');
      await waitFor(() => expect(results.last).toBe('false'));
      expect(probeReading('notice')).toBe(`${t('notSaved', { reason: SAVE_REFUSAL_SAID })} (error)`);
      expect(probeReading('locked')).toBe('no');
    });

    it('one action runs at a time', async () => {
      const late = deferred<RawAnswer>();
      await mount({ [PULL]: () => late.promise });
      await findProbeReading('sync', LINKED);
      press('pull');
      await findProbeReading('locked', 'yes');
      press('guarded change');
      await waitFor(() => expect(results.last).toBe('false'));
      await act(async () => late.resolve(ok(linked())));
    });
  });
});
