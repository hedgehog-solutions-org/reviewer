import {
  act, fireEvent, render, screen, waitFor,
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
import FakeHandle from '../../support/fake-handle';
import { type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { registers } from '../../support/registers';
import { press } from '../../support/review-probe';
import { LOCAL, linked } from '../../support/sync-views';
import flush from '../../support/flush';

const NOT_RESPONDING = 'Reviewer is not responding';
const SYNC = 'GET /api/books/a/sync';
const CHECK = 'POST /api/books/a/sync/check';
const PULL = 'POST /api/books/a/pull';
const PUSH = 'POST /api/books/a/push';
const REPOSITORIES = 'GET /api/repositories';

const LISTED: readonly Repository[] = [
  {
    address: 'https://ged.example.org', name: 'Example Repository', builtIn: true, account: null,
  },
];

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

const SIGNING_IN = {
  'POST /api/repositories/code': ok({}),
  'POST /api/repositories/session': ok({ account: { id: 'a1', name: 'Olena', role: 'contributor' } }),
};

const signIn = async () => {
  fireEvent.input(await screen.findByLabelText('E-mail address'), { target: { value: 'o@example.org' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
  fireEvent.input(await screen.findByLabelText('Code from the e-mail'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
};

const twice = (first: RawAnswer | Error, then: RawAnswer | Error) => {
  let turns = 0;

  return () => {
    turns += 1;

    return turns === 1 ? first : then;
  };
};

describe('the sync context', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    results.last = '-';
    results.ran = '-';
    publisher.run = null;
  });

  describe('what the repository says about the open book', () => {
    it('opening a book shows what the app knows, then what the repository has that is new', async () => {
      const { http } = await mount();
      expect(await screen.findByText('sync: linked 2 in, 0 changes')).toBeInTheDocument();
      expect(asked(http)).toEqual(expect.arrayContaining([SYNC, REPOSITORIES, CHECK]));
    });

    it('the repositories listed are counted, for the bar to name one among several', async () => {
      const other = { ...LISTED[0], address: 'https://b.org', builtIn: false };
      await mount({ [REPOSITORIES]: ok({ repositories: [...LISTED, other] }) });
      expect(await screen.findByText('repositories: 2')).toBeInTheDocument();
    });

    it('opening a local book asks no repository what is new', async () => {
      const { http } = await mount({ [SYNC]: ok(LOCAL) });
      await screen.findByText('sync: local');
      await flush();
      expect(asked(http)).not.toContain(CHECK);
    });

    it('opening a book its repository removed asks the repository nothing', async () => {
      const { http } = await mount({ [SYNC]: ok(linked({ bookRemoved: { note: null } })) });
      await screen.findByText('sync: linked - in, 0 changes');
      await flush();
      expect(asked(http)).not.toContain(CHECK);
    });

    it('opening a link that only a signed-in pull can bring up to date asks the repository nothing', async () => {
      const { http } = await mount({ [SYNC]: ok(linked({ rebaseNeedsSignIn: true })) });
      await screen.findByText('sync: linked - in, 0 changes');
      await flush();
      expect(asked(http)).not.toContain(CHECK);
    });

    it('a view the server refuses shows nothing of a repository', async () => {
      await mount({ [SYNC]: refused('gone', 'No such book') });
      await flush();
      expect(screen.getByText('sync: -')).toBeInTheDocument();
    });

    it('a check that fails changes nothing', async () => {
      await mount({ [CHECK]: new Error('down') });
      await screen.findByText('sync: linked - in, 0 changes');
      await flush();
      expect(screen.getByText('sync: linked - in, 0 changes')).toBeInTheDocument();
    });

    it('a check that could not reach the repository changes nothing', async () => {
      await mount({ [CHECK]: ok(linked({ incoming: 5, unreachable: true })) });
      await screen.findByText('sync: linked - in, 0 changes');
      await flush();
      expect(screen.getByText('sync: linked - in, 0 changes')).toBeInTheDocument();
    });

    it('a repository closed for a while is shown with the wait it gave', async () => {
      const payload503 = { code: RefusalCode.Unavailable, error: 'closed', details: { retryAfter: 150 } };
      await mount({ [CHECK]: { status: 503, payload: payload503 } });
      expect(await screen.findByText('closed: yes 3')).toBeInTheDocument();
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

      expect(await screen.findByText('throttled: 4')).toBeInTheDocument();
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

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('p1 done');
      expect(await screen.findByText('sync: linked - in, 1 changes')).toBeInTheDocument();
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

      await screen.findByText('sync: linked - in, 0 changes');
      press('p1 done');
      await screen.findByText('sync: linked - in, 1 changes');
      await act(async () => late.resolve(ok(linked({ incoming: 3 }))));
      expect(await screen.findByText('sync: linked 3 in, 1 changes')).toBeInTheDocument();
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
      await screen.findByText('sync: local');
      await act(async () => late.resolve(ok(linked({ incoming: 9 }))));
      await flush();
      expect(screen.getByText('sync: local')).toBeInTheDocument();
    });

    it('opening another book draws no mark of the one before until its own view arrives', async () => {
      const own = deferred<RawAnswer>();
      await mount({ 'GET /api/books/b/sync': () => own.promise });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('open b');
      await screen.findByText('book: b at 1');
      expect(screen.getByText('sync: -')).toBeInTheDocument();
      expect(screen.getByText('view alone: -')).toBeInTheDocument();
      await act(async () => own.resolve(ok(LOCAL)));
      expect(await screen.findByText('sync: local')).toBeInTheDocument();
    });

    it('the repository is not asked for a book whose view has not arrived', async () => {
      const own = deferred<RawAnswer>();
      const { http } = await mount({ 'GET /api/books/b/sync': () => own.promise });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('open b');
      await screen.findByText('book: b at 1');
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

      await screen.findByText('sync: linked - in, 0 changes');
      press('recheck');
      await screen.findByText('sync: linked 1 in, 0 changes');
      await act(async () => late.resolve(ok(linked({ incoming: 7 }))));
      await flush();
      expect(screen.getByText('sync: linked 1 in, 0 changes')).toBeInTheDocument();
    });

    it('a value typed in a book of a repository counts as a change to push until it is saved', async () => {
      await mount({ 'PUT /api/books/a/status': ok({ version: 'v2' }) });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('typed');
      expect(await screen.findByText('unsaved: yes')).toBeInTheDocument();
      press('p1 done');
      expect(await screen.findByText('unsaved: no')).toBeInTheDocument();
    });

    it('a value typed in a local book is not a change to push', async () => {
      await mount({ [SYNC]: ok(LOCAL) });
      await screen.findByText('sync: local');
      press('typed');
      await flush();
      expect(screen.getByText('unsaved: no')).toBeInTheDocument();
    });

    it('the network going away is shown, and coming back asks the repository at once', async () => {
      const { http } = await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);

      act(() => {
        window.dispatchEvent(new Event('offline'));
      });

      expect(screen.getByText('offline: yes')).toBeInTheDocument();
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);

      act(() => {
        window.dispatchEvent(new Event('online'));
      });

      expect(screen.getByText('offline: no')).toBeInTheDocument();
      await waitFor(() => expect(count(http, CHECK)).toBe(2));
    });
  });

  describe('a review page that has gone', () => {
    it('the network coming back the moment the page goes asks the repository nothing', async () => {
      const { http, container } = await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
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
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('take view for a');
      expect(await screen.findByText('sync: linked 5 in, 0 changes')).toBeInTheDocument();
    });

    it('a view answered elsewhere for a book no longer open is dropped', async () => {
      await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('take view for b');
      await flush();
      expect(screen.getByText('sync: linked 2 in, 0 changes')).toBeInTheDocument();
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

      await screen.findByText('sync: linked - in, 0 changes');
      press('recheck');
      press('take view for a');
      await screen.findByText('sync: linked 5 in, 0 changes');
      await act(async () => late.resolve(ok(linked({ incoming: 7 }))));
      await flush();
      expect(screen.getByText('sync: linked 5 in, 0 changes')).toBeInTheDocument();
    });
  });

  describe('the view on its own', () => {
    it('the view is read on its own, as the repository says it', async () => {
      await mount();
      expect(await screen.findByText('view alone: linked 2 in, 0 changes')).toBeInTheDocument();
    });

    it('where no repository is followed, no view is read', () => {
      render(<ViewProbe />);
      expect(screen.getByText('view alone: -')).toBeInTheDocument();
    });
  });

  describe('the watch', () => {
    afterEach(() => vi.useRealTimers());

    it('the open book\'s repository is asked by itself after a few minutes', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { http } = await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5 * 60_000);
      });

      await waitFor(() => expect(count(http, CHECK)).toBe(2));
    });

    it('the watch asks nothing for a book whose view has not arrived', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const own = deferred<RawAnswer>();
      const { http } = await mount({ 'GET /api/books/b/sync': () => own.promise });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('open b');
      await screen.findByText('book: b at 1');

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
      await screen.findByText('sync: linked 2 in, 0 changes');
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

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      expect(await screen.findByText('notice: Pulled: 2 records updated')).toBeInTheDocument();
      expect(count(http, 'GET /api/books/a')).toBe(2);
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('a pull saves the values typed first', async () => {
      const handle = new FakeHandle(0, 'fields.father', 'Petro', 'Pavlo');

      const { http } = await mount({
        [PULL]: ok(linked({ pulled: { updated: 0, conflicts: 0, statusReset: [] } })),
        'PUT /api/books/a': ok({ version: 'v2' }),
      }, handle);

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      await screen.findByText('notice: Nothing new');
      expect(asked(http).indexOf('PUT /api/books/a')).toBeLessThan(asked(http).indexOf(PULL));
    });

    it('a pull holds the transcript until the book is read again', async () => {
      const late = deferred<RawAnswer>();
      await mount({ [PULL]: () => late.promise });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      expect(await screen.findByText('locked: yes')).toBeInTheDocument();
      expect(screen.getByText('acting: pull (busy)')).toBeInTheDocument();
      await act(async () => late.resolve(PULLED(1)));
      expect(await screen.findByText('locked: no')).toBeInTheDocument();
      expect(screen.getByText('acting: -')).toBeInTheDocument();
    });

    it('a pull while the server does not answer unlocks the transcript', async () => {
      await mount({ [PULL]: new Error('down') });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      expect(await screen.findByText(`notice: ${NOT_RESPONDING} (error)`)).toBeInTheDocument();
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('a pull the repository refuses says why, unlocks the transcript and reads nothing again', async () => {
      const { http } = await mount({ [PULL]: refused('behind', 'The repository is busy') });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      expect(await screen.findByText('notice: Not pulled: The repository is busy (error)')).toBeInTheDocument();
      expect(screen.getByText('locked: no')).toBeInTheDocument();
      expect(count(http, 'GET /api/books/a')).toBe(1);
    });

    it('a pull refused while the repository is closed says so and shows it closed', async () => {
      await mount({ [PULL]: { status: 503, payload: { code: RefusalCode.Unavailable, error: 'closed' } } });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      expect(await screen.findByText('notice: Not pulled: the repository is closed for a while: try again later (nothing here is lost) (error)')).toBeInTheDocument();
      expect(screen.getByText('closed: yes -')).toBeInTheDocument();
    });

    it('a bug during a pull unlocks the transcript and is reported', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});

      await mount({
        [PULL]: () => {
          throw new Error('a bug');
        },
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      expect(await screen.findByText(`notice: ${NOT_RESPONDING} (error)`)).toBeInTheDocument();
      expect(screen.getByText('locked: no')).toBeInTheDocument();
      expect(error).toHaveBeenCalled();
    });

    it('a pull that needs a sign-in is not made again when the sign-in is turned down', async () => {
      const { http } = await mount({ [PULL]: refused(RefusalCode.SignInNeeded, 'Sign in') });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
      expect(await screen.findByText('locked: no')).toBeInTheDocument();
      expect(count(http, PULL)).toBe(1);
      expect(screen.getByText('notice: -')).toBeInTheDocument();
    });

    it('a pull that needs a sign-in, answered after another book was opened, asks for no sign-in', async () => {
      const late = deferred<RawAnswer>();

      await mount({
        [PULL]: () => late.promise,
        'GET /api/books/b/sync': ok(LOCAL),
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      await screen.findByText('locked: yes');
      press('open b');
      await screen.findByText('book: b at 1');
      await act(async () => late.resolve(refused(RefusalCode.SignInNeeded, 'Sign in')));
      await flush();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('a push that needs a sign-in, answered after another book was opened, asks for no sign-in', async () => {
      const late = deferred<RawAnswer>();

      await mount({
        [PUSH]: () => late.promise,
        'GET /api/books/b/sync': ok(LOCAL),
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('push');
      await screen.findByText('locked: yes');
      press('open b');
      await screen.findByText('book: b at 1');
      await act(async () => late.resolve(refused(RefusalCode.SignInNeeded, 'Sign in')));
      await flush();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('a pull that needs a sign-in pulls again once signed in, and says what it brought', async () => {
      const { http } = await mount({
        [PULL]: twice(refused(RefusalCode.SignInNeeded, 'Sign in'), PULLED(2)),
        ...SIGNING_IN,
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      await signIn();
      expect(await screen.findByText('notice: Pulled: 2 records updated')).toBeInTheDocument();
      expect(count(http, PULL)).toBe(2);
    });

    it('a pull answered after another book was opened is dropped', async () => {
      const late = deferred<RawAnswer>();

      const { http } = await mount({
        [PULL]: () => late.promise,
        'GET /api/books/b/sync': ok(LOCAL),
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      await screen.findByText('locked: yes');
      press('open b');
      await screen.findByText('book: b at 1');
      await act(async () => late.resolve(PULLED(4)));
      await flush();
      expect(screen.getByText('notice: -')).toBeInTheDocument();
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

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('push');
      expect(await screen.findByText(/^notice: Pushed: 2 changes sent/)).toBeInTheDocument();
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

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('push');
      await screen.findByText(/^notice: Pushed: 1 change sent/);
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

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('push');
      await screen.findByText(/^notice: Pushed: 1 change sent/);
      await waitFor(() => expect(count(http, 'GET /api/books/a')).toBe(2));
    });

    it('a push that needs a sign-in pushes again once signed in', async () => {
      const pushed = ok(linked({
        pushed: {
          sent: 2, applied: 1, refused: [], withdrawn: 0, needsPull: false,
        },
      }));

      const { http } = await mount({
        [PUSH]: twice(refused(RefusalCode.SignInNeeded, 'Sign in'), pushed),
        ...SIGNING_IN,
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('push');
      await signIn();
      expect(await screen.findByText(/^notice: Pushed: 2 changes sent/)).toBeInTheDocument();
      expect(count(http, PUSH)).toBe(2);
    });

    it('a push the server does not answer says it is not responding and unlocks', async () => {
      await mount({ [PUSH]: new Error('down') });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('push');
      expect(await screen.findByText(`notice: ${NOT_RESPONDING} (error)`)).toBeInTheDocument();
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('a push of chosen changes sends only those', async () => {
      const { http } = await mount({
        [PUSH]: ok(linked({
          pushed: {
            sent: 1, refused: [], withdrawn: 0, needsPull: false,
          },
        })),
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('push r1');
      await screen.findByText(/^notice: Pushed: 1 change sent/);
      expect(http.calls.find((call) => `${call.method} ${call.path}` === PUSH)?.body).toEqual({ only: ['record:r1'] });
    });

    it('a push refused reads the book again and says why, after what the pull it made first brought', async () => {
      const { http } = await mount({
        [PUSH]: refused('behind', 'Refused', { pulledFirst: { updated: 1, conflicts: 0, statusReset: [] } }),
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('push');
      expect(await screen.findByText('notice: Pulled: 1 record updated · Not pushed: Refused (error)')).toBeInTheDocument();
      expect(count(http, 'GET /api/books/a')).toBe(2);
    });

    it('a push whose sign-in is turned down reads the book again when it wrote it first', async () => {
      const { http } = await mount({
        [PUSH]: refused(RefusalCode.SignInNeeded, 'Sign in', { reread: true }),
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('push');
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(count(http, 'GET /api/books/a')).toBe(2));
      expect(count(http, PUSH)).toBe(1);
    });
  });

  describe('Push pressed', () => {
    it('Push pressed while signed in asks for the push', async () => {
      await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('ask push');
      expect(await screen.findByText('push asked: 1')).toBeInTheDocument();
    });

    it('Push pressed while signed out asks for the push only once signed in', async () => {
      await mount({ [SYNC]: SIGNED_OUT, [CHECK]: SIGNED_OUT });
      await screen.findByText('sync: linked - in, 0 changes');
      press('ask push');
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
      await flush();
      expect(screen.getByText('push asked: 0')).toBeInTheDocument();
    });

    it('signing in first is not asked for a book that is signed in already', async () => {
      await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('sign in first');
      await waitFor(() => expect(results.last).toBe('true'));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('signing in first is not asked for a book of no repository', async () => {
      await mount({ [SYNC]: ok(LOCAL) });
      await screen.findByText('sync: local');
      press('sign in first');
      await waitFor(() => expect(results.last).toBe('true'));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('signing in first is turned down when the sign-in is', async () => {
      await mount({ [SYNC]: SIGNED_OUT, [CHECK]: SIGNED_OUT });
      await screen.findByText('sync: linked - in, 0 changes');
      press('sign in first');
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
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

      await screen.findByText('sync: linked - in, 0 changes');
      press('keep local');
      expect(await screen.findByText('notice: Kept as a local book: it can be published again')).toBeInTheDocument();
      expect(count(http, 'GET /api/books')).toBe(2);
      expect(count(http, 'GET /api/books/a')).toBe(2);
    });

    it('keeping a book local that the server refuses says why and reads nothing again', async () => {
      const { http } = await mount({
        [SYNC]: REMOVED,
        'POST /api/books/a/sync/unlink': { status: 422, payload: { error: 'Still linked.' } },
      });

      await screen.findByText('sync: linked - in, 0 changes');
      press('keep local');
      expect(await screen.findByText('notice: Not kept as a local book: Still linked. (error)')).toBeInTheDocument();
      expect(count(http, 'GET /api/books/a')).toBe(1);
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('a book still of its repository is not kept as a local one', async () => {
      const { http } = await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('keep local');
      await flush();
      expect(asked(http)).not.toContain('POST /api/books/a/sync/unlink');
    });
  });

  describe('publishing', () => {
    it('publishing with nothing to ask asks nothing of the server', async () => {
      const { http } = await mount({ [SYNC]: ok(LOCAL) });
      await screen.findByText('sync: local');
      const before = http.calls.length;
      press('publish');
      await flush();
      expect(http.calls.length).toBe(before);
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('publishing asks with the book and the repositories, then reads the list and the book again', async () => {
      const seen: string[] = [];

      publisher.run = async (bookId, listed) => {
        seen.push(`${bookId} ${listed.length}`);

        return linked({ published: { id: 'b1', finished: true } });
      };

      const { http } = await mount({ [SYNC]: ok(LOCAL) });
      await screen.findByText('sync: local');
      press('register publisher');
      press('publish');
      expect(await screen.findByText('notice: Published to Example Repository')).toBeInTheDocument();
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
        [REPOSITORIES]: twice(ok({ repositories: LISTED }), { status: 500, payload: { error: 'Settings unreadable.' } }),
      });

      await screen.findByText('sync: local');
      press('register publisher');
      press('publish');
      expect(await screen.findByText('notice: Not published: Settings unreadable. (error)')).toBeInTheDocument();
      expect(publishers).toBe(0);
      expect(count(http, 'GET /api/books/a')).toBe(1);
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('publishing turned down reads nothing again', async () => {
      publisher.run = async () => null;
      const { http } = await mount({ [SYNC]: ok(LOCAL) });
      await screen.findByText('sync: local');
      press('register publisher');
      press('publish');
      await waitFor(() => expect(count(http, REPOSITORIES)).toBe(2));
      await flush();
      expect(count(http, 'GET /api/books/a')).toBe(1);
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('a book of a repository is not published', async () => {
      publisher.run = vi.fn(async () => null);
      await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('register publisher');
      press('publish');
      await flush();
      expect(publisher.run).not.toHaveBeenCalled();
    });
  });

  describe('reading the book again', () => {
    it('the open book is read again at the selected record', async () => {
      const { http } = await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('select r2');
      press('reread a');
      await waitFor(() => expect(results.last).toBe('true'));
      expect(count(http, 'GET /api/books/a')).toBe(2);
      expect(screen.getByText('record: r2')).toBeInTheDocument();
    });

    it('a book that is not the open one is not read again', async () => {
      const { http } = await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('reread b');
      await waitFor(() => expect(results.last).toBe('false'));
      expect(asked(http)).not.toContain('GET /api/books/b');
    });

    it('a book the server will not send again says why', async () => {
      let reads = 0;

      await mount({
        'GET /api/books/a': () => {
          reads += 1;

          return reads === 1 ? ok(payload(registers())) : refused('gone', 'It is gone');
        },
      });

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('reread a');
      await waitFor(() => expect(results.last).toBe('false'));
      expect(screen.getByText('notice: Cannot open a: It is gone (error)')).toBeInTheDocument();
    });
  });

  describe('an action that reads the book again', () => {
    it('an action runs for the open book', async () => {
      await mount();
      await screen.findByText('sync: linked 2 in, 0 changes');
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

      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      await screen.findByText('locked: yes');
      press('leave');
      await act(async () => late.resolve(PULLED(4)));
      await flush();
      expect(screen.getByText('locked: no')).toBeInTheDocument();
      expect(screen.getByText('notice: -')).toBeInTheDocument();
      expect(count(http, 'GET /api/books/a')).toBe(1);
    });

    it('an action does not run when a value typed cannot be saved, and says why', async () => {
      const handle = new FakeHandle(0, 'fields.father', 'Petro', 'Pavlo');
      await mount({ 'PUT /api/books/a': refused('bad', 'Not allowed') }, handle);
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('guarded change');
      await waitFor(() => expect(results.last).toBe('false'));
      expect(screen.getByText('notice: Not saved: Not allowed. (error)')).toBeInTheDocument();
      expect(screen.getByText('locked: no')).toBeInTheDocument();
    });

    it('one action runs at a time', async () => {
      const late = deferred<RawAnswer>();
      await mount({ [PULL]: () => late.promise });
      await screen.findByText('sync: linked 2 in, 0 changes');
      press('pull');
      await screen.findByText('locked: yes');
      press('guarded change');
      await waitFor(() => expect(results.last).toBe('false'));
      await act(async () => late.resolve(ok(linked())));
    });
  });
});
