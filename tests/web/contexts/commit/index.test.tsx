import {
  act, fireEvent, render, waitFor,
} from '@testing-library/preact';
import { useEffect, useState } from 'preact/hooks';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { ChangeState, HeldCode } from '@domain/sync';
import { DetailsProvider, useDetails } from '@contexts/details';
import { useEditing } from '@contexts/editing';
import { SyncProvider, useSync } from '@contexts/sync';
import { CommitProvider, useCommit, useCommitOpen } from '@contexts/commit';
import { details } from '../../support/book-details';
import {
  TWO_EDITS, conflict, edited, pushedWith, statusChange, withChanges,
} from '../../support/commit-views';
import deferred from '../../support/deferred';
import { findElement, queryElement } from '../../support/elements';
import FakeHandle from '../../support/fake-handle';
import { type Call, type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { registers } from '../../support/registers';
import { findProbeReading, probeReading } from '../../support/probe-reading';
import { press } from '../../support/review-probe';
import { linked } from '../../support/sync-views';
import flush from '../../support/flush';
import { t } from '../../support/words';

const SYNC = 'GET /api/books/a/sync';
const CHECK = 'POST /api/books/a/sync/check';
const PUSH = 'POST /api/books/a/push';
const UNDO = 'POST /api/books/a/sync/undo';
const RESOLVE = 'POST /api/books/a/sync/resolve';
const SEND_AGAIN = 'POST /api/books/a/sync/send-again';
const REMOVE = 'POST /api/books/a/sync/remove';
const BOOK = 'GET /api/books/a';
const SAID = '  Read again,\nagainst the scans  ';
const SENT = 'Read again,\nagainst the scans';
const REFUSAL = 'not this one';
const REFUSAL_SAID = 'Not this one.';
const NOT_RESPONDING_SAID = `${t('notRespondingShort')}.`;
const R1_REFUSED = `edit:r1=${REFUSAL_SAID}`;
const R1_NOT_RESPONDING = `edit:r1=${NOT_RESPONDING_SAID}`;

const refused = (code: string, error: string): RawAnswer => ({
  status: 422, payload: { code, error },
});

const REJECTED = linked({ rejected: [{ record: 'r1', title: 'Record r1', note: 'Wrong name' }] });
const CONFLICTED = withChanges([edited('r2')], { conflicts: [conflict('r1')] });

const SUGGESTION = withChanges([edited('r1', {
  state: ChangeState.Rejected, heldCode: HeldCode.RejectedSuggestion, held: 'rejected',
})]);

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

const CommitProbe = ({ handle }: { handle?: FakeHandle | undefined }) => {
  const commit = useCommit();
  const sync = useSync();
  const { form } = useDetails();
  const { register } = useEditing();
  const [pending] = useState(handle);
  const [said, setSaid] = useState('');
  useEffect(() => (pending ? register(pending) : undefined), [pending, register]);
  const { sheet, shownInBook } = commit;

  const errors = Object.entries(sheet?.cards ?? {})
    .filter(([, card]) => card.error !== null)
    .map(([key, card]) => `${key}=${card.error}`);

  const asking = Object.entries(sheet?.cards ?? {})
    .filter(([, card]) => card.confirming || card.removing)
    .map(([key]) => key);

  return (
    <div>
      <p>{`view: ${sync.view ? `${sync.view.changes.length} changes` : '-'}`}</p>
      <p>{`commit: ${commit.shown ? 'open' : 'closed'}`}</p>
      <p>{`loaded: ${sheet?.loaded ? 'yes' : 'no'}`}</p>
      <p>{`rows: ${sheet?.rows.map((row) => row.id).join(', ') ?? '-'}`}</p>
      <p>{`ticked: ${sheet?.rows.filter((row) => row.ticked).map((row) => row.id).join(', ') ?? '-'}`}</p>
      <p>{`selected: ${sheet?.selected ?? '-'}`}</p>
      <p>{`push: ${sheet ? `${sheet.count}${sheet.pushable ? '' : ' (disabled)'}` : '-'}`}</p>
      <p>{`busy: ${sheet?.busy ? 'yes' : 'no'}`}</p>
      <p>{`errors: ${errors.join(' | ') || '-'}`}</p>
      <p>{`asking: ${asking.join(', ') || '-'}`}</p>
      <p>{`focus: ${sheet ? `${sheet.focus.target} ${sheet.focus.key} ${sheet.focus.action ?? ''}`.trim() : '-'}`}</p>
      <p>{`rejected open: ${sheet?.rejectedOpen ? 'yes' : 'no'}`}</p>
      <p>{`in book: ${shownInBook ? `${shownInBook.record ?? '-'} ${shownInBook.part ?? '-'} ${shownInBook.editing ? 'edit' : 'show'}` : '-'}`}</p>
      <p>{`details: ${form ? 'open' : 'closed'}`}</p>
      <p>{`message: ${said || '-'}`}</p>
      <Act name="ask push" run={() => sync.askPush()} />
      <Act name="recheck" run={() => sync.recheck()} />
      <Act name="open commit" run={() => commit.open()} />
      <Act name="open at r2" run={() => commit.open({ record: 'r2' })} />
      <Act name="open at p1" run={() => commit.open({ part: 'p1' })} />
      <Act name="close commit" run={() => commit.close()} />
      <Act name="select row r2" run={() => commit.select('record:r2')} />
      <Act name="tick row r1" run={() => commit.tick('record:r1')} />
      <Act name="tick part p1" run={() => commit.tick('head:p1')} />
      <Act name="fold rejected" run={() => commit.foldRejected()} />
      <Act name="undo r1" run={() => commit.undo('edit:r1')} />
      <Act name="undo r2" run={() => commit.undo('edit:r2')} />
      <Act name="keep mine" run={() => commit.keepMine('conflict:r1')} />
      <Act name="take theirs" run={() => commit.takeTheirs('conflict:r1')} />
      <Act name="ask send again" run={() => commit.askSendAgain('edit:r1')} />
      <Act name="cancel send again" run={() => commit.cancelSendAgain('edit:r1')} />
      <Act name="send again" run={() => commit.sendAgain('edit:r1')} />
      <Act name="ask send rejected again" run={() => commit.askSendAgain('rejected:r1')} />
      <Act name="send rejected again" run={() => commit.sendAgain('rejected:r1')} />
      <Act name="ask remove" run={() => commit.askRemove('rejected:r1')} />
      <Act name="cancel remove" run={() => commit.cancelRemove('rejected:r1')} />
      <Act name="remove" run={() => commit.remove('rejected:r1')} />
      <Act name="show r2" run={() => commit.show('edit:r2')} />
      <Act name="show p2 status" run={() => commit.show('status:p2')} />
      <Act name="edit rejected" run={() => commit.edit('rejected:r1')} />
      <Act name="edit details" run={() => commit.editDetails()} />
      <Act name="push ticked" run={() => commit.push()} />
      <Act name="say" run={() => commit.setMessage(SAID)} />
      <Act name="read message" run={() => setSaid(commit.message())} />
    </div>
  );
};

const OpenerAlone = () => {
  const open = useCommitOpen();

  return <Act name="open alone at r2" run={() => open({ record: 'r2' })} />;
};

const Providers = ({ handle }: { handle?: FakeHandle | undefined }) => (
  <SyncProvider>
    <DetailsProvider>
      <CommitProvider>
        <CommitProbe handle={handle} />
        <OpenerAlone />
      </CommitProvider>
    </DetailsProvider>
  </SyncProvider>
);

const Leaving = () => {
  const [here, setHere] = useState(true);

  return (
    <div>
      {here && <Providers />}
      <Act name="leave" run={() => setHere(false)} />
    </div>
  );
};

const mount = (routes: Readonly<Record<string, Route>> = {}, handle?: FakeHandle) => (
  mountReview(<Providers handle={handle} />, {
    book: registers(),
    routes: {
      [SYNC]: ok(TWO_EDITS),
      'GET /api/repositories': ok({ repositories: [] }),
      [CHECK]: ok(TWO_EDITS),
      'GET /api/books/a/details': ok(details()),
      ...routes,
    },
  })
);

const viewed = () => waitFor(() => expect(probeReading('view')).not.toBe('-'));

const opened = async (routes: Readonly<Record<string, Route>> = {}, handle?: FakeHandle) => {
  const mounted = await mount(routes, handle);
  await viewed();
  press('open commit');
  await findProbeReading('loaded', 'yes');

  return mounted;
};

interface Calls { readonly calls: readonly Call[] }

const asked = (http: Calls, call: string) => (
  http.calls.filter((each) => `${each.method} ${each.path}` === call)
);

const bodies = (http: Calls, call: string) => asked(http, call).map((each) => each.body);

describe('<CommitProvider>', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('opening', () => {
    it('Push pressed opens the dialog once signed in', async () => {
      await mount();
      await viewed();
      press('ask push');
      await findProbeReading('commit', 'open');
    });

    it('Push pressed signs in first, and opens nothing when the sign-in is turned down', async () => {
      const signedOut = ok(linked({ signedIn: false, changes: TWO_EDITS.changes }));
      await mount({ [SYNC]: signedOut, [CHECK]: signedOut });
      await viewed();
      press('ask push');
      fireEvent.click(await findElement('.sign-in__cancel'));
      await flush();
      expect(probeReading('commit')).toBe('closed');
    });

    it('opening reads the local changes afresh and says it is loading until they come', async () => {
      const late = deferred<RawAnswer>();
      let reads = 0;

      const { http } = await mount({
        [SYNC]: () => {
          reads += 1;

          return reads === 1 ? ok(TWO_EDITS) : late.promise;
        },
      });

      await findProbeReading('view', '2 changes');
      press('open commit');
      await findProbeReading('commit', 'open');
      expect(probeReading('loaded')).toBe('no');
      expect(probeReading('push')).toBe('2 (disabled)');
      await act(async () => late.resolve(ok(withChanges([edited('r1')]))));
      await findProbeReading('loaded', 'yes');
      expect(probeReading('rows')).toBe('head:p1, record:r1');
      expect(asked(http, SYNC)).toHaveLength(2);
    });

    it('local changes that cannot be read leave what the bar knew', async () => {
      let reads = 0;

      await mount({
        [SYNC]: () => {
          reads += 1;

          return reads === 1 ? ok(TWO_EDITS) : ok('not a view');
        },
      });

      await viewed();
      press('open commit');
      await findProbeReading('loaded', 'yes');
      expect(probeReading('rows')).toBe('head:p1, record:r1, record:r2');
      expect(probeReading('push')).toBe('2');
    });

    it('the list takes the focus when the dialog opens', async () => {
      await opened();
      expect(probeReading('focus')).toBe('home');
    });

    it('a value typed that cannot be saved keeps the dialog closed and says why', async () => {
      const handle = new FakeHandle(0, 'fields.father', 'Petro', 'Pavlo');
      await mount({ 'PUT /api/books/a': refused('bad', REFUSAL) }, handle);
      await viewed();
      press('open commit');
      await findProbeReading('notice', `${t('notSaved', { reason: REFUSAL_SAID })} (error)`);
      expect(probeReading('commit')).toBe('closed');
    });

    it('a chip opens the dialog at its change', async () => {
      await mount();
      await viewed();
      press('open at r2');
      await findProbeReading('selected', 'record:r2');
    });

    it('a chip of a part opens the dialog at its status', async () => {
      await mount({ [SYNC]: ok(withChanges([edited('r1'), statusChange('p1')])) });
      await viewed();
      press('open at p1');
      await findProbeReading('selected', 'part:p1');
    });

    it('the opener on its own opens the dialog at a change', async () => {
      await mount();
      await viewed();
      press('open alone at r2');
      await findProbeReading('selected', 'record:r2');
    });

    it('with no commit dialog on the page the opener opens nothing and throws nothing', () => {
      render(<OpenerAlone />);
      expect(() => press('open alone at r2')).not.toThrow();
      expect(queryElement('.dialog')).toBeNull();
    });

    it('the changes read for a dialog closed meanwhile are dropped', async () => {
      const late = deferred<RawAnswer>();
      let reads = 0;

      await mount({
        [SYNC]: () => {
          reads += 1;

          return reads === 1 ? ok(TWO_EDITS) : late.promise;
        },
      });

      await viewed();
      press('open commit');
      await findProbeReading('commit', 'open');
      press('close commit');
      await act(async () => late.resolve(ok(withChanges([edited('r1')]))));
      await flush();
      expect(probeReading('commit')).toBe('closed');
      expect(probeReading('view')).toBe('2 changes');
    });

    it('opening another book closes the dialog', async () => {
      await opened({ 'GET /api/books/b/sync': ok(linked()) });
      press('open b');
      await findProbeReading('book', 'b at 1');
      await findProbeReading('commit', 'closed');
    });

    it('a new view while the dialog is open keeps what was ticked and the row selected', async () => {
      let checks = 0;

      await opened({
        [CHECK]: () => {
          checks += 1;

          return ok(checks === 1 ? TWO_EDITS : withChanges([edited('r1'), edited('r2'), edited('r3')]));
        },
      });

      press('tick row r1');
      press('select row r2');
      press('recheck');
      await findProbeReading('rows', 'head:p1, record:r1, record:r2, head:p2, record:r3');
      expect(probeReading('ticked')).toBe('record:r2, record:r3');
      expect(probeReading('selected')).toBe('record:r2');
    });
  });

  describe('pushing', () => {
    it('Push sends only the ticked changes and closes the dialog', async () => {
      const { http } = await opened({ [PUSH]: ok(TWO_EDITS) });
      press('tick row r1');
      press('push ticked');
      await findProbeReading('commit', 'closed');
      await waitFor(() => expect(bodies(http, PUSH)).toEqual([{ only: ['record:r2'] }]));
    });

    it('Push with nothing ticked sends nothing', async () => {
      const { http } = await opened();
      press('tick part p1');
      press('push ticked');
      await flush();
      expect(probeReading('commit')).toBe('open');
      expect(asked(http, PUSH)).toHaveLength(0);
    });
  });

  describe('undoing a change', () => {
    it('undo asks the server, takes the view it answers and reads the book again at the same record', async () => {
      const { http } = await opened({ [UNDO]: ok(withChanges([edited('r2')])) });
      press('select row r2');
      press('undo r1');
      await findProbeReading('rows', 'head:p1, record:r2');
      expect(bodies(http, UNDO)).toEqual([{ record: 'r1' }]);
      await waitFor(() => expect(asked(http, BOOK)).toHaveLength(2));
      expect(probeReading('record')).toBe('r1');
    });

    it('undo saves the values typed first', async () => {
      const handle = new FakeHandle(0, 'fields.father', 'Petro', 'Pavlo');

      const { http } = await opened({
        [UNDO]: ok(TWO_EDITS), 'PUT /api/books/a': ok({ version: 'v2' }),
      }, handle);

      press('undo r1');
      await waitFor(() => expect(asked(http, UNDO)).toHaveLength(1));
      const order = http.calls.map((call) => `${call.method} ${call.path}`);
      expect(order.indexOf('PUT /api/books/a')).toBeLessThan(order.indexOf(UNDO));
    });

    it('undo holds the transcript and every button until the book is read again', async () => {
      const late = deferred<RawAnswer>();
      await opened({ [UNDO]: () => late.promise });
      press('undo r1');
      await findProbeReading('locked', 'yes');
      expect(probeReading('busy')).toBe('yes');
      expect(probeReading('focus')).toBe('home');
      await act(async () => late.resolve(ok(TWO_EDITS)));
      await findProbeReading('locked', 'no');
      await findProbeReading('busy', 'no');
    });

    it('an undo refused says why on its card and reads the changes again', async () => {
      const { http } = await opened({ [UNDO]: refused('bad', REFUSAL) });
      press('undo r1');
      await findProbeReading('errors', R1_REFUSED);
      await waitFor(() => expect(asked(http, SYNC).length).toBeGreaterThanOrEqual(3));
      expect(probeReading('locked')).toBe('no');
    });

    it('an undo while the server does not answer says so on its card and releases the transcript', async () => {
      await opened({ [UNDO]: new Error('down') });
      press('undo r1');
      await findProbeReading('errors', R1_NOT_RESPONDING);
      await findProbeReading('busy', 'no');
      expect(probeReading('locked')).toBe('no');
    });

    it('a bug during an undo releases the transcript and is reported', async () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

      await opened({
        [UNDO]: () => {
          throw new TypeError('bug');
        },
      });

      press('undo r1');
      await waitFor(() => expect(spy).toHaveBeenCalled());
      await findProbeReading('busy', 'no');
      expect(probeReading('locked')).toBe('no');
    });

    it('an undo refused keeps its refusal once the card is drawn again', async () => {
      await opened({ [UNDO]: refused('bad', REFUSAL) });
      press('undo r1');
      await findProbeReading('errors', R1_REFUSED);
      press('select row r2');
      expect(probeReading('errors')).toBe(R1_REFUSED);
    });

    const refusedAfterClosing = async (routes: Readonly<Record<string, Route>> = {}) => {
      const late = deferred<RawAnswer>();
      const mounted = await opened({ [UNDO]: () => late.promise, ...routes });
      press('undo r1');
      await findProbeReading('locked', 'yes');
      press('close commit');
      await act(async () => late.resolve(refused('bad', REFUSAL)));
      await findProbeReading('locked', 'no');

      return mounted;
    };

    it('an undo refused after the dialog was closed is said at once', async () => {
      const { http } = await refusedAfterClosing();
      expect(probeReading('notice')).toBe(`${REFUSAL_SAID} (error)`);
      expect(asked(http, UNDO)).toHaveLength(1);
    });

    it('an undo refused after the dialog was closed is on its card when it is opened again', async () => {
      await refusedAfterClosing();
      press('open commit');
      await findProbeReading('loaded', 'yes');
      expect(probeReading('errors')).toBe(R1_REFUSED);
      press('close commit');
      press('open commit');
      await findProbeReading('loaded', 'yes');
      expect(probeReading('errors')).toBe('-');
    });

    it('a refusal answered after the dialog was reopened shows on its card', async () => {
      const late = deferred<RawAnswer>();
      await opened({ [UNDO]: () => late.promise });
      press('undo r1');
      await findProbeReading('locked', 'yes');
      press('close commit');
      await findProbeReading('commit', 'closed');
      press('open commit');
      await findProbeReading('loaded', 'yes');
      await act(async () => late.resolve(refused('bad', REFUSAL)));
      await findProbeReading('locked', 'no');
      expect(probeReading('errors')).toBe(R1_REFUSED);
      press('close commit');
      press('open commit');
      await findProbeReading('loaded', 'yes');
      expect(probeReading('errors')).toBe('-');
    });

    it('an undo unanswered after the dialog was closed is said at once and kept for its card', async () => {
      const late = deferred<RawAnswer>();
      await opened({ [UNDO]: () => late.promise });
      press('undo r1');
      await findProbeReading('locked', 'yes');
      press('close commit');
      await act(async () => late.resolve(ok('not a view')));
      await findProbeReading('locked', 'no');
      expect(probeReading('notice')).toBe(`${NOT_RESPONDING_SAID} (error)`);
      press('open commit');
      await findProbeReading('loaded', 'yes');
      expect(probeReading('errors')).toBe(R1_NOT_RESPONDING);
    });

    it('an undo refused after the dialog was closed is not shown for another book', async () => {
      await refusedAfterClosing({ 'GET /api/books/b/sync': ok(TWO_EDITS) });
      press('open b');
      await findProbeReading('book', 'b at 1');
      press('open commit');
      await findProbeReading('loaded', 'yes');
      expect(probeReading('errors')).toBe('-');
    });

    it('an undo under way when the page is left releases the transcript', async () => {
      const late = deferred<RawAnswer>();

      await mountReview(<Leaving />, {
        book: registers(),
        routes: {
          [SYNC]: ok(TWO_EDITS),
          'GET /api/repositories': ok({ repositories: [] }),
          [CHECK]: ok(TWO_EDITS),
          [UNDO]: () => late.promise,
        },
      });

      await viewed();
      press('open commit');
      await findProbeReading('loaded', 'yes');
      press('undo r1');
      await findProbeReading('locked', 'yes');
      press('leave');
      await act(async () => late.resolve(ok(TWO_EDITS)));
      await flush();
      expect(probeReading('locked')).toBe('no');
    });

    it('an undo answered after another book was opened applies nothing to it', async () => {
      const late = deferred<RawAnswer>();

      const { http } = await opened({
        [UNDO]: () => late.promise, 'GET /api/books/b/sync': ok(linked()),
      });

      press('undo r1');
      await findProbeReading('locked', 'yes');
      press('open b');
      await findProbeReading('book', 'b at 1');
      await act(async () => late.resolve(ok(withChanges([edited('r2')]))));
      await findProbeReading('locked', 'no');
      expect(probeReading('book')).toBe('b at 1');
      expect(asked(http, BOOK)).toHaveLength(1);
    });

    it('one action runs at a time', async () => {
      const late = deferred<RawAnswer>();
      const { http } = await opened({ [UNDO]: () => late.promise });
      press('undo r1');
      press('undo r2');
      await findProbeReading('locked', 'yes');
      await act(async () => late.resolve(ok(TWO_EDITS)));
      await findProbeReading('locked', 'no');
      expect(bodies(http, UNDO)).toEqual([{ record: 'r1' }]);
    });
  });

  describe('resolving a conflict', () => {
    it('Keep mine resolves the conflict keeping this copy’s record', async () => {
      const { http } = await opened({ [SYNC]: ok(CONFLICTED), [RESOLVE]: ok(withChanges([edited('r2')])) });
      press('keep mine');
      await waitFor(() => expect(bodies(http, RESOLVE)).toEqual([{ record: 'r1', keep: 'mine' }]));
      await waitFor(() => expect(asked(http, BOOK)).toHaveLength(2));
    });

    it('Take theirs resolves the conflict taking the repository’s record', async () => {
      const { http } = await opened({ [SYNC]: ok(CONFLICTED), [RESOLVE]: ok(withChanges([edited('r2')])) });
      press('take theirs');
      await waitFor(() => expect(bodies(http, RESOLVE)).toEqual([{ record: 'r1', keep: 'theirs' }]));
    });
  });

  describe('sending a rejected suggestion again', () => {
    it('Send again asks first on the card, then sends it again', async () => {
      const { http } = await opened({ [SYNC]: ok(SUGGESTION), [SEND_AGAIN]: ok(SUGGESTION) });
      press('ask send again');
      await findProbeReading('asking', 'edit:r1');
      expect(probeReading('focus')).toBe('action edit:r1 confirm-send-again');
      press('send again');
      await waitFor(() => expect(bodies(http, SEND_AGAIN)).toEqual([{ record: 'r1' }]));
    });

    it('Send again turned down sends nothing and goes back to its button', async () => {
      const { http } = await opened({ [SYNC]: ok(SUGGESTION) });
      press('ask send again');
      press('cancel send again');
      await findProbeReading('asking', '-');
      expect(probeReading('focus')).toBe('action edit:r1 send-again');
      expect(asked(http, SEND_AGAIN)).toHaveLength(0);
    });

    it('a rejected record of this account is sent again as it is', async () => {
      const { http } = await opened({ [SYNC]: ok(REJECTED), [SEND_AGAIN]: ok(REJECTED) });
      press('ask send rejected again');
      press('send rejected again');
      await waitFor(() => expect(bodies(http, SEND_AGAIN)).toEqual([{ record: 'r1' }]));
    });
  });

  describe('removing a rejected record', () => {
    it('Remove asks first on the card, then takes the record out', async () => {
      const { http } = await opened({ [SYNC]: ok(REJECTED), [REMOVE]: ok(linked()) });
      press('ask remove');
      await findProbeReading('asking', 'rejected:r1');
      expect(probeReading('focus')).toBe('action rejected:r1 confirm-remove');
      press('remove');
      await waitFor(() => expect(bodies(http, REMOVE)).toEqual([{ record: 'r1' }]));
    });

    it('Remove turned down goes back to its button', async () => {
      await opened({ [SYNC]: ok(REJECTED) });
      press('ask remove');
      press('cancel remove');
      await findProbeReading('focus', 'action rejected:r1 remove');
    });
  });

  describe('the transcript', () => {
    it('showing a change closes the dialog and shows its record in the transcript', async () => {
      await opened();
      press('show r2');
      await findProbeReading('commit', 'closed');
      expect(probeReading('record')).toBe('r2');
      expect(probeReading('revealed')).toMatch(/^1#/);
      expect(probeReading('in book')).toBe('1 - show');
    });

    it('showing a status closes the dialog and opens its part', async () => {
      await opened({ [SYNC]: ok(withChanges([edited('r1'), statusChange('p2')])) });
      press('show p2 status');
      await findProbeReading('commit', 'closed');
      expect(probeReading('open')).toMatch(/p2/);
      expect(probeReading('in book')).toBe('- p2 show');
    });

    it('editing a rejected record shows it and asks for its first value', async () => {
      await opened({ [SYNC]: ok(REJECTED) });
      press('edit rejected');
      await findProbeReading('in book', '0 - edit');
      expect(probeReading('commit')).toBe('closed');
    });

    it('nothing is shown in the transcript while it is held', async () => {
      const late = deferred<RawAnswer>();
      await opened({ [UNDO]: () => late.promise });
      press('undo r1');
      await findProbeReading('locked', 'yes');
      press('show r2');
      expect(probeReading('commit')).toBe('open');
      await act(async () => late.resolve(ok(TWO_EDITS)));
      await findProbeReading('locked', 'no');
    });
  });

  describe('the book’s details', () => {
    it('Edit details opens the details form over the dialog', async () => {
      await opened();
      press('edit details');
      await findProbeReading('details', 'open');
      expect(probeReading('commit')).toBe('open');
      expect(probeReading('busy')).toBe('yes');
    });
  });

  describe('the rejected records', () => {
    it('the rejected records are folded until unfolded', async () => {
      await opened({ [SYNC]: ok(REJECTED) });
      expect(probeReading('rejected open')).toBe('no');
      press('fold rejected');
      await findProbeReading('rejected open', 'yes');
    });
  });

  describe('the message of a push', () => {
    const PUSHED = pushedWith(TWO_EDITS, 1);
    const NOTHING_SENT = pushedWith(TWO_EDITS, 0);

    it('is sent with the push, without the white space around it, and nothing is sent without one', async () => {
      const { http } = await opened({ [PUSH]: ok(PUSHED) });
      press('say');
      press('push ticked');
      await findProbeReading('commit', 'closed');
      await waitFor(() => expect(bodies(http, PUSH)).toEqual([{ only: ['record:r1', 'record:r2'], message: SENT }]));
    });

    it('is not sent when it is only white space', async () => {
      const { http } = await opened({ [PUSH]: ok(PUSHED) });
      press('push ticked');
      await waitFor(() => expect(bodies(http, PUSH)).toEqual([{ only: ['record:r1', 'record:r2'] }]));
    });

    it('stays while the dialog is closed and opened again, as it was typed', async () => {
      await opened();
      press('say');
      press('close commit');
      await findProbeReading('commit', 'closed');
      press('open commit');
      await findProbeReading('loaded', 'yes');
      press('read message');
      await findProbeReading('message', SAID);
    });

    it('is gone once the repository took the push', async () => {
      await opened({ [PUSH]: ok(PUSHED) });
      press('say');
      press('push ticked');
      await findProbeReading('commit', 'closed');
      await waitFor(() => expect(probeReading('busy')).toBe('no'));
      press('open commit');
      await findProbeReading('loaded', 'yes');
      press('read message');
      await flush();
      expect(probeReading('message')).toBe('-');
    });

    it.each([
      ['refused', refused('bad', REFUSAL)],
      ['not answered', new Error('down')],
      ['answered with nothing sent', ok(NOTHING_SENT)],
    ])('stays where the push was %s, to send again', async (_, answer) => {
      await opened({ [PUSH]: answer });
      press('say');
      press('push ticked');
      await findProbeReading('commit', 'closed');
      await waitFor(() => expect(probeReading('busy')).toBe('no'));
      press('open commit');
      await findProbeReading('loaded', 'yes');
      press('read message');
      await findProbeReading('message', SAID);
    });

    it('is not kept for another book', async () => {
      await opened();
      press('say');
      press('close commit');
      press('open b');
      await findProbeReading('book', 'b at 1');
      press('read message');
      await flush();
      expect(probeReading('message')).toBe('-');
    });
  });
});
