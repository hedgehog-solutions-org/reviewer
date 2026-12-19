import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { SyncProvider, useSync } from '@contexts/sync';
import type { Publisher } from '@typings/sync-context';
import ModKey from '@platform/mod-key';
import type { Repository } from '@typings/repository';
import { ChangeState } from '@domain/sync';
import type { Change, SyncView } from '@typings/sync';
import Transcript from '@pages/review/components/transcript';
import RepositoryBar from '@pages/review/components/repository-bar';
import deferred from '../../../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { LOCAL, linked } from '../../../../support/sync-views';
import { findProbeReading } from '../../../../support/probe-reading';
import tipOf from '../../../../support/tips';
import { t, tc } from '../../../../support/words';

const SYNC = 'GET /api/books/a/sync';
const CHECK = 'POST /api/books/a/sync/check';

const ONE: readonly Repository[] = [
  {
    address: 'https://ged.example.org', name: 'Example Repository', builtIn: true, account: null,
  },
];

const TWO: readonly Repository[] = [
  ...ONE, {
    address: 'https://b.org', name: 'B', builtIn: false, account: null,
  },
];

const LOCAL_CHANGE: Change = {
  kind: 'edit', record: 'r1', state: ChangeState.Local, key: 'record:r1',
};

const REPOSITORY_NAME = ONE[0]!.name;
const SENDABLE = linked({ canPush: true, changes: [LOCAL_CHANGE] });

const publisher: { run: Publisher | null } = { run: null };

const Probe = () => {
  const { requestPush, setPublisher } = useSync();

  return (
    <div>
      <p>{`push asked: ${requestPush}`}</p>
      <button type="button" className="probe__publisher" onClick={() => setPublisher(publisher.run)}>register publisher</button>
    </div>
  );
};

const mount = async (view: SyncView | Route, more: Readonly<Record<string, Route>> = {}) => {
  const route = 'repository' in view ? ok(view) : view;

  return mountReview(
    <SyncProvider>
      <Transcript />
      <RepositoryBar />
      <Probe />
    </SyncProvider>,
    {
      routes: {
        [SYNC]: route,
        [CHECK]: route,
        'GET /api/repositories': ok({ repositories: ONE }),
        ...more,
      },
    },
  );
};

const bar = () => getElement('.repository-bar');
const pull = () => getElement('.repository-bar__button--pull');
const push = () => getElement('.repository-bar__button--push');
const log = () => getElement('.repository-bar__button--log');
const publish = () => getElement('.repository-bar__button--publish');
const signIn = () => getElement('.repository-bar__button--sign-in');
const keep = () => getElement('.repository-bar__button--keep');
const notice = () => getElement('.repository-bar__notice');
const noticeLabel = () => getElement('.repository-bar__notice-label');
const conflicts = () => getElement('.repository-bar__button--conflicts');
const status = () => getElement('.dialog.status');
const REMOVAL_NOTE = 'A second upload of the same archive file.';

const CONFLICT = {
  record: 'r1', part: null, title: 'Ivan', mine: null, theirs: null,
};

const hidden = (element: HTMLElement) => element.hidden;
const withKey = (words: string, key: string) => `${words} (${ModKey.label(key)})`;

const PULL_TIP = withKey(t('pullTitle'), 'P');
const SEND_TIP = withKey(t('pushTitle'), 'K');
const NOTHING_TIP = withKey(t('pushNothing'), 'K');
const records = (count: number) => `${count} ${tc(count, 'record')}`;
const changes = (count: number) => `${count} ${tc(count, 'change')}`;

describe('<RepositoryBar>', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    publisher.run = null;
  });

  describe('what it shows', () => {
    it('no bar is shown while nothing is known of the book\'s repository', async () => {
      await mount({ status: 404, payload: { error: 'gone' } });
      expect(bar()).not.toBeVisible();
    });

    it('the bar of a local book draws the Publish button alone, and Publish asks the publisher', async () => {
      publisher.run = vi.fn(async () => null);
      await mount(LOCAL);
      await waitFor(() => expect(bar()).toBeVisible());
      expect(tipOf(publish())).toBe(t('publishTitle'));
      expect(publish().textContent).toBe(t('publish'));
      expect(hidden(pull())).toBe(true);
      expect(hidden(push())).toBe(true);
      expect(hidden(log())).toBe(true);
      fireEvent.click(getElement('.probe__publisher'));
      fireEvent.click(publish());
      await waitFor(() => expect(publisher.run).toHaveBeenCalled());
    });

    it('Push waits while there is nothing to send', async () => {
      await mount(linked());
      await waitFor(() => expect(tipOf(push())).toBe(NOTHING_TIP));
      expect(push()).toBeDisabled();
    });

    it('the repository is named only when there are several', async () => {
      await mount(linked(), { 'GET /api/repositories': ok({ repositories: TWO }) });
      await waitFor(() => expect(getElement('.repository-bar__name').textContent).toBe(REPOSITORY_NAME));
      expect(getElement('.repository-bar__name')).toBeVisible();
    });

    it('the repository is not named when it is the only one', async () => {
      await mount(linked());
      await waitFor(() => expect(hidden(pull())).toBe(false));
      expect(getElement('.repository-bar__name')).not.toBeVisible();
    });

    it('what is new there and what a push would send are counted, and said in full', async () => {
      await mount(linked({ incoming: 3, canPush: true, changes: [LOCAL_CHANGE] }));
      const incoming = await findElement('.repository-bar__count--incoming');
      await waitFor(() => expect(incoming.textContent).toBe('3 ↓'));
      const said = t('incomingLabel', { records: records(3) });
      expect(incoming).toHaveAttribute('aria-label', said);
      expect(tipOf(incoming)).toBe(said);
      const outgoing = getElement('.repository-bar__count--outgoing');
      expect(outgoing.textContent).toBe('1 ↑');
      expect(outgoing).toHaveAttribute('aria-label', t('outgoingLabel', { changes: changes(1) }));
    });

    it('a count of nothing is not shown', async () => {
      await mount(linked({ incoming: 0 }));
      await waitFor(() => expect(hidden(pull())).toBe(false));
      expect(hidden(getElement('.repository-bar__count--incoming'))).toBe(true);
      expect(hidden(getElement('.repository-bar__count--outgoing'))).toBe(true);
    });

    it('Pull is ready when there is something new, and Push when there is something to send', async () => {
      await mount(linked({ incoming: 2, canPush: true, changes: [LOCAL_CHANGE] }));
      await waitFor(() => expect(getElement('.repository-bar__count--incoming').textContent).toBe('2 ↓'));
      expect(pull()).toHaveClass('repository-bar__button--ready');
      expect(push()).toHaveClass('repository-bar__button--ready');
    });

    it('Push has the warning tone while a conflict stands, and says so', async () => {
      await mount(linked({
        conflicts: [{
          record: 'r1', part: null, title: 'Ivan', mine: null, theirs: null,
        }],
      }));

      await waitFor(() => expect(tipOf(push())).toBe(withKey(t('pushConflicts'), 'K')));
      expect(push()).toHaveClass('repository-bar__button--conflict');
    });

    it('the first notice is shown in a few words, with how many more there are', async () => {
      await mount(linked({ problems: ['one', 'two'], needsPull: true }));
      await waitFor(() => expect(noticeLabel().textContent).toBe(`2 ${tc(2, 'problem')}`));
      expect(notice()).toHaveClass('repository-bar__notice--problems');
      expect(getElement('.repository-bar__notice-more').textContent).toBe('+1');
    });

    it('a book with nothing the matter shows no notice', async () => {
      await mount(linked());
      await waitFor(() => expect(hidden(pull())).toBe(false));
      expect(hidden(notice())).toBe(true);
    });

    it('a book its repository removed offers to keep it as a local book, the moderator’s note kept out of the bar', async () => {
      await mount(linked({ bookRemoved: { note: REMOVAL_NOTE } }));
      await waitFor(() => expect(keep()).toBeVisible());
      expect(keep().textContent).toBe(t('keepLocal'));
      expect(noticeLabel().textContent).toBe(t('noticeRemovedLabel'));
      expect(hidden(getElement('.repository-bar__notice-more'))).toBe(true);
      expect(bar().textContent).not.toContain(REMOVAL_NOTE);
      expect(hidden(pull())).toBe(true);
    });

    it('conflicts are counted on a button of their own beside Push, and none is shown without them', async () => {
      await mount(linked());
      await waitFor(() => expect(hidden(pull())).toBe(false));
      expect(hidden(conflicts())).toBe(true);
    });

    it('a link that only a signed-in pull can bring up to date offers Sign in', async () => {
      await mount(linked({ rebaseNeedsSignIn: true }));
      await waitFor(() => expect(signIn()).toBeVisible());
      expect(signIn().textContent).toBe(t('repositorySignIn'));
      expect(hidden(pull())).toBe(true);
    });

    it('with no network the bar says Offline in place of its buttons', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      await mount(linked());
      const offline = await findElement('.repository-bar__offline');
      await waitFor(() => expect(offline).toBeVisible());
      expect(offline.textContent).toBe(t('offline'));
      expect(tipOf(offline)).toBe(t('offlineTitle'));
      expect(hidden(pull())).toBe(true);
    });

    it('a value typed in a book of a repository offers Push before it is saved', async () => {
      await mount(linked());
      await waitFor(() => expect(tipOf(push())).toBe(NOTHING_TIP));
      expect(push()).toBeDisabled();
      fireEvent.click(getElement('.part[data-part="p1"] .part__head'));
      fireEvent.input(allElements('.transcript .value')[0]!);
      await waitFor(() => expect(tipOf(push())).toBe(SEND_TIP));
      expect(push()).toBeEnabled();
    });
  });

  describe('its buttons', () => {
    it('a book of a repository shows its log, Pull and Push instead of Publish; Pull pulls, and every button waits while it runs', async () => {
      const late = deferred<RawAnswer>();
      const { http } = await mount(SENDABLE, { 'POST /api/books/a/pull': () => late.promise });
      await waitFor(() => expect(pull()).toBeEnabled());
      expect(hidden(pull())).toBe(false);
      expect(hidden(push())).toBe(false);
      expect(hidden(log())).toBe(false);
      expect(hidden(publish())).toBe(true);
      expect(tipOf(pull())).toBe(PULL_TIP);
      expect(pull()).toHaveAccessibleName(PULL_TIP);
      expect(tipOf(log())).toBe(t('logOpenTitle'));
      expect(log()).toHaveAccessibleName(t('logOpenTitle'));
      expect(push()).toBeEnabled();
      expect(tipOf(push())).toBe(SEND_TIP);
      expect(push()).toHaveAccessibleName(SEND_TIP);
      fireEvent.click(pull());
      await waitFor(() => expect(tipOf(pull())).toBe(t('pulling')));
      expect(pull()).toHaveAccessibleName(t('pulling'));
      expect(pull()).toBeDisabled();
      expect(push()).toBeDisabled();
      expect(bar()).toHaveClass('repository-bar--busy');
      expect(pull()).toHaveClass('repository-bar__button--busy');
      expect(getElement('.spinner', pull())).toHaveAttribute('aria-hidden', 'true');
      expect(pull().querySelector('.spinner + .repository-bar__icon')).not.toBeNull();
      expect(allElements('.spinner', bar())).toHaveLength(1);
      expect(http.calls.some((call) => call.path === '/api/books/a/pull')).toBe(true);
      await act(async () => late.resolve(ok(linked())));
      await waitFor(() => expect(pull()).toBeEnabled());
      expect(allElements('.spinner', bar())).toHaveLength(0);
    });

    it('Push asks for the push, and a press keeps the focus in the value being edited', async () => {
      await mount(SENDABLE);
      await waitFor(() => expect(push()).toBeEnabled());
      expect(fireEvent.mouseDown(push())).toBe(false);
      fireEvent.click(push());
      await findProbeReading('push asked', '1');
    });

    it('Sign in pulls, which asks for the sign-in', async () => {
      const { http } = await mount(linked({ rebaseNeedsSignIn: true }), {
        'POST /api/books/a/pull': ok(linked()),
      });

      await waitFor(() => expect(signIn()).toBeVisible());
      fireEvent.click(signIn());
      await waitFor(() => expect(http.calls.some((call) => call.path === '/api/books/a/pull')).toBe(true));
    });

    it('Keep as a local book keeps it, and says so while it does', async () => {
      const late = deferred<RawAnswer>();

      await mount(linked({ bookRemoved: { note: null } }), {
        'POST /api/books/a/sync/unlink': () => late.promise,
      });

      await waitFor(() => expect(keep()).toBeVisible());
      expect(tipOf(keep())).toBe(t('keepLocalTitle'));
      fireEvent.click(keep());
      await waitFor(() => expect(keep().textContent).toBe(t('keepingLocal')));
      expect(keep()).toBeDisabled();
      expect(keep()).toHaveClass('repository-bar__button--busy');
      expect(getElement('.spinner', keep())).toHaveAttribute('aria-hidden', 'true');
      await act(async () => late.resolve(ok(LOCAL)));
    });

    it('the conflicts button asks for the push, where they are settled', async () => {
      await mount(linked({ conflicts: [CONFLICT, CONFLICT] }));
      await waitFor(() => expect(conflicts()).toBeVisible());
      expect(conflicts().textContent).toBe(tc(2, 'barConflicts', { n: '2' }));
      expect(tipOf(conflicts())).toBe(t('pushConflicts'));
      fireEvent.click(conflicts());
      await findProbeReading('push asked', '1');
    });

    it('a button pressed by a key has the focus back once its action ends', async () => {
      const late = deferred<RawAnswer>();
      await mount(SENDABLE, { 'POST /api/books/a/pull': () => late.promise });
      await waitFor(() => expect(pull()).toBeEnabled());
      pull().focus();
      fireEvent.click(pull());
      await waitFor(() => expect(tipOf(pull())).toBe(t('pulling')));
      act(() => (document.activeElement as HTMLElement | null)?.blur());
      await act(async () => late.resolve(ok(SENDABLE)));
      await waitFor(() => expect(pull()).toHaveFocus());
    });
  });

  describe('what a notice says when it is pressed', () => {
    it('one notice is said whole under its own words, and Close and Escape take it away', async () => {
      const { user } = await mount(linked({ needsPull: true }));
      await waitFor(() => expect(notice()).toBeVisible());
      await user.click(notice());
      expect(getElement('.dialog__title', status()).textContent).toBe(t('noticeNeedsPullLabel'));
      expect(getElement('.status__text').textContent).toBe(t('noticeNeedsPull'));
      expect(queryElement('.status__label')).toBeNull();
      await user.click(getElement('.status__close'));
      expect(queryElement('.dialog.status')).toBeNull();
      expect(notice()).toHaveFocus();
      await user.click(notice());
      await user.keyboard('{Escape}');
      expect(queryElement('.dialog.status')).toBeNull();
    });

    it('several notices are each said under their own words, the validator’s problems one to a line', async () => {
      const { user } = await mount(linked({ problems: ['one', 'two'], needsPull: true }));
      await waitFor(() => expect(notice()).toBeVisible());
      await user.click(notice());
      expect(getElement('.dialog__title', status()).textContent).toBe(t('noticesTitle'));

      expect(allElements('.status__label').map((label) => label.textContent))
        .toEqual([`2 ${tc(2, 'problem')}`, t('noticeNeedsPullLabel')]);

      expect(allElements('.status__line').map((line) => line.textContent)).toEqual(['one', 'two']);
    });

    it('the note of the moderator who removed the book is shown whole, as plain text, and the book can be kept from there', async () => {
      const note = `${REMOVAL_NOTE}\n<b>See the other book.</b>`;

      const { user, http } = await mount(linked({ bookRemoved: { note } }), {
        'POST /api/books/a/sync/unlink': ok(LOCAL),
      });

      await waitFor(() => expect(notice()).toBeVisible());
      await user.click(notice());
      expect(getElement('.status__note-text').textContent).toBe(note);
      expect(status().querySelector('b')).toBeNull();
      await user.click(getElement('.status__keep'));
      expect(queryElement('.dialog.status')).toBeNull();

      await waitFor(() => expect(http.calls.some((call) => call.path === '/api/books/a/sync/unlink'))
        .toBe(true));
    });

    it('a removal with no note shows none', async () => {
      const { user } = await mount(linked({ bookRemoved: { note: null } }));
      await waitFor(() => expect(notice()).toBeVisible());
      await user.click(notice());
      expect(queryElement('.status__note')).toBeNull();
    });

    it('a notice that a pull settles offers the pull, and the pull closes it', async () => {
      const { user, http } = await mount(linked({ needsPull: true }), {
        'POST /api/books/a/pull': ok(linked()),
      });

      await waitFor(() => expect(notice()).toBeVisible());
      await user.click(notice());
      await user.click(getElement('.status__pull'));
      expect(queryElement('.dialog.status')).toBeNull();
      await waitFor(() => expect(http.calls.some((call) => call.path === '/api/books/a/pull')).toBe(true));
    });

    it('a notice that only a sign-in settles offers it, and one that neither settles offers only Close', async () => {
      const view = await mount(linked({ rebaseNeedsSignIn: true }));
      await waitFor(() => expect(notice()).toBeVisible());
      await view.user.click(notice());
      expect(getElement('.status__sign-in')).toBeVisible();
      expect(queryElement('.status__pull')).toBeNull();
      view.unmount();
      const other = await mount(linked({ problems: ['one'] }));
      await waitFor(() => expect(notice()).toBeVisible());
      await other.user.click(notice());
      expect(allElements('.dialog__button', status())).toEqual([getElement('.status__close')]);
    });

    it('closes by itself when what it told of is over', async () => {
      const held = deferred<RawAnswer>();

      const { user } = await mount(linked({ needsPull: true, problems: ['one'] }), {
        'POST /api/books/a/pull': () => held.promise,
      });

      await waitFor(() => expect(notice()).toBeVisible());
      fireEvent.click(pull());
      await user.click(notice());
      expect(status()).toBeInTheDocument();
      await act(async () => held.resolve(ok(linked())));
      await waitFor(() => expect(queryElement('.dialog.status')).toBeNull());
    });
  });
});
