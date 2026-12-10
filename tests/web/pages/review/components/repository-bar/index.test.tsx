import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { SyncProvider, useSync } from '@contexts/sync';
import type { Publisher } from '@typings/sync-context';
import type { Repository } from '@typings/repository';
import { ChangeState } from '@domain/sync';
import type { Change, SyncView } from '@typings/sync';
import Transcript from '@pages/review/components/transcript';
import RepositoryBar from '@pages/review/components/repository-bar';
import deferred from '../../../../support/deferred';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import { LOCAL, linked } from '../../../../support/sync-views';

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

const SENDABLE = linked({ canPush: true, changes: [LOCAL_CHANGE] });

const publisher: { run: Publisher | null } = { run: null };

const Probe = () => {
  const { requestPush, setPublisher } = useSync();

  return (
    <div>
      <p>{`push asked: ${requestPush}`}</p>
      <button type="button" onClick={() => setPublisher(publisher.run)}>register publisher</button>
    </div>
  );
};

const mount = async (view: SyncView | Route, more: Readonly<Record<string, Route>> = {}) => {
  const route = 'repository' in view ? ok(view) : view;

  const mounted = await mountReview(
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

  return { ...mounted, bar: () => mounted.container.querySelector<HTMLElement>('.repository-bar')! };
};

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const hidden = (selector: string) => document.querySelector<HTMLElement>(selector)?.hidden;

describe('the repository bar', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    publisher.run = null;
  });

  describe('what it shows', () => {
    it('no bar is shown while nothing is known of the book\'s repository', async () => {
      const { bar } = await mount({ status: 404, payload: { error: 'gone' } });
      expect(bar()).not.toBeVisible();
    });

    it('the bar of a local book draws the Publish button alone', async () => {
      const { bar } = await mount(LOCAL);
      await waitFor(() => expect(bar()).toBeVisible());
      expect(button('Publish…')).toHaveAttribute('title', expect.stringMatching(/^Publish this book/));
      expect(hidden('.repository-bar__button--pull')).toBe(true);
      expect(hidden('.repository-bar__button--push')).toBe(true);
      expect(hidden('.repository-bar__button--log')).toBe(true);
    });

    it('a book of a repository shows its log, Pull and Push instead of Publish', async () => {
      await mount(linked());
      await waitFor(() => expect(hidden('.repository-bar__button--pull')).toBe(false));
      expect(hidden('.repository-bar__button--push')).toBe(false);
      expect(hidden('.repository-bar__button--log')).toBe(false);
      expect(button('History of changes')).toBeInTheDocument();
      expect(hidden('.repository-bar__button--publish')).toBe(true);
    });

    it('Pull and Push say what they do and end with their key', async () => {
      await mount(SENDABLE);
      expect(await screen.findByRole('button', { name: 'Take in what changed in the repository (Ctrl+P)' })).toBeEnabled();
      expect(button('Send your changes to the repository (Ctrl+K)')).toBeEnabled();
    });

    it('Push waits while there is nothing to send', async () => {
      await mount(linked());
      expect(await screen.findByRole('button', { name: 'Nothing to send (Ctrl+K)' })).toBeDisabled();
    });

    it('the repository is named only when there are several', async () => {
      const { container } = await mount(linked(), { 'GET /api/repositories': ok({ repositories: TWO }) });
      const name = () => container.querySelector('.repository-bar__name');
      await waitFor(() => expect(name()).toHaveTextContent('Example Repository'));
      expect(name()).toBeVisible();
    });

    it('the repository is not named when it is the only one', async () => {
      const { container } = await mount(linked());
      await waitFor(() => expect(hidden('.repository-bar__button--pull')).toBe(false));
      expect(container.querySelector('.repository-bar__name')).not.toBeVisible();
    });

    it('what is new there and what a push would send are counted, and said in full', async () => {
      await mount(linked({ incoming: 3, canPush: true, changes: [LOCAL_CHANGE] }));
      const incoming = await screen.findByText('3 ↓');
      expect(incoming).toHaveAttribute('aria-label', '3 records changed in the repository since your last pull');
      expect(incoming).toHaveAttribute('title', '3 records changed in the repository since your last pull');
      expect(screen.getByText('1 ↑')).toHaveAttribute('aria-label', '1 change a push would send');
    });

    it('a count of nothing is not shown', async () => {
      await mount(linked({ incoming: 0 }));
      await waitFor(() => expect(hidden('.repository-bar__button--pull')).toBe(false));
      expect(hidden('.repository-bar__count--incoming')).toBe(true);
      expect(hidden('.repository-bar__count--outgoing')).toBe(true);
    });

    it('Pull is ready when there is something new, and Push when there is something to send', async () => {
      await mount(linked({ incoming: 2, canPush: true, changes: [LOCAL_CHANGE] }));
      await screen.findByText('2 ↓');
      expect(document.querySelector('.repository-bar__button--pull')).toHaveClass('repository-bar__button--ready');
      expect(document.querySelector('.repository-bar__button--push')).toHaveClass('repository-bar__button--ready');
    });

    it('Push has the warning tone while a conflict stands, and says so', async () => {
      await mount(linked({
        conflicts: [{
          record: 'r1', part: null, title: 'Ivan', mine: null, theirs: null,
        }],
      }));

      const push = await screen.findByRole('button', { name: /^Conflicts to settle before a push/ });
      expect(push).toHaveClass('repository-bar__button--conflict');
    });

    it('the first notice is shown and all of them are its title', async () => {
      await mount(linked({ problems: ['one', 'two'], needsPull: true }));
      const notice = await screen.findByText(/problems/);
      expect(notice).toHaveClass('repository-bar__notice');
      expect(notice.title.split('\n')).toHaveLength(2);
    });

    it('a book its repository removed offers to keep it as a local book, the note given the room', async () => {
      const { bar } = await mount(linked({ bookRemoved: { note: null } }));
      expect(await screen.findByRole('button', { name: 'Keep as a local book' })).toBeVisible();
      expect(bar()).toHaveClass('repository-bar--wide');
      expect(document.querySelector('.repository-bar__notice')).toHaveClass('repository-bar__notice--wide');
      expect(hidden('.repository-bar__button--pull')).toBe(true);
    });

    it('a link that only a signed-in pull can bring up to date offers Sign in', async () => {
      await mount(linked({ rebaseNeedsSignIn: true }));
      expect(await screen.findByRole('button', { name: 'Sign in' })).toBeVisible();
      expect(hidden('.repository-bar__button--pull')).toBe(true);
    });

    it('with no network the bar says Offline in place of its buttons', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      await mount(linked());
      const offline = await screen.findByText('Offline');
      expect(offline).toBeVisible();
      expect(offline).toHaveAttribute('title', expect.stringMatching(/^No network connection/));
      expect(hidden('.repository-bar__button--pull')).toBe(true);
    });

    it('a value typed in a book of a repository offers Push before it is saved', async () => {
      const { container } = await mount(linked());
      await screen.findByRole('button', { name: 'Nothing to send (Ctrl+K)' });
      fireEvent.click(container.querySelector('.part[data-part="p1"] .part__head')!);
      fireEvent.input(container.querySelector('.transcript .value')!);
      expect(await screen.findByRole('button', { name: /^Send your changes/ })).toBeEnabled();
    });
  });

  describe('its buttons', () => {
    it('Pull pulls, and every button waits while it runs', async () => {
      const late = deferred<RawAnswer>();
      const { bar, http } = await mount(SENDABLE, { 'POST /api/books/a/pull': () => late.promise });
      fireEvent.click(await screen.findByRole('button', { name: /^Take in what changed/ }));
      expect(await screen.findByRole('button', { name: 'Pulling…' })).toBeDisabled();
      expect(button(/^Send your changes/)).toBeDisabled();
      expect(bar()).toHaveClass('repository-bar--busy');
      expect(button('Pulling…')).toHaveClass('repository-bar__button--busy');
      expect(button('Pulling…').querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
      expect(button('Pulling…').querySelector('.spinner + .repository-bar__icon')).not.toBeNull();
      expect(bar().querySelectorAll('.spinner')).toHaveLength(1);
      expect(http.calls.some((call) => call.path === '/api/books/a/pull')).toBe(true);
      await act(async () => late.resolve(ok(linked())));
      expect(await screen.findByRole('button', { name: /^Take in what changed/ })).toBeEnabled();
      expect(bar().querySelector('.spinner')).toBeNull();
    });

    it('Push asks for the push', async () => {
      await mount(SENDABLE);
      fireEvent.click(await screen.findByRole('button', { name: /^Send your changes/ }));
      expect(await screen.findByText('push asked: 1')).toBeInTheDocument();
    });

    it('Sign in pulls, which asks for the sign-in', async () => {
      const { http } = await mount(linked({ rebaseNeedsSignIn: true }), {
        'POST /api/books/a/pull': ok(linked()),
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
      await waitFor(() => expect(http.calls.some((call) => call.path === '/api/books/a/pull')).toBe(true));
    });

    it('Keep as a local book keeps it, and says so while it does', async () => {
      const late = deferred<RawAnswer>();

      await mount(linked({ bookRemoved: { note: null } }), {
        'POST /api/books/a/sync/unlink': () => late.promise,
      });

      fireEvent.click(await screen.findByRole('button', { name: 'Keep as a local book' }));
      const keeping = await screen.findByRole('button', { name: 'Keeping…' });
      expect(keeping).toBeDisabled();
      expect(keeping).toHaveClass('repository-bar__button--busy');
      expect(keeping.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
      await act(async () => late.resolve(ok(LOCAL)));
    });

    it('Publish asks the publisher', async () => {
      publisher.run = vi.fn(async () => null);
      await mount(LOCAL);
      fireEvent.click(button('register publisher'));
      fireEvent.click(await screen.findByRole('button', { name: 'Publish…' }));
      await waitFor(() => expect(publisher.run).toHaveBeenCalled());
    });

    it('a press keeps the focus in the value being edited', async () => {
      await mount(SENDABLE);
      const push = await screen.findByRole('button', { name: /^Send your changes/ });
      expect(fireEvent.mouseDown(push)).toBe(false);
    });

    it('a button pressed by a key has the focus back once its action ends', async () => {
      const late = deferred<RawAnswer>();
      await mount(SENDABLE, { 'POST /api/books/a/pull': () => late.promise });
      const pull = await screen.findByRole('button', { name: /^Take in what changed/ });
      pull.focus();
      fireEvent.click(pull);
      await screen.findByRole('button', { name: 'Pulling…' });
      act(() => (document.activeElement as HTMLElement | null)?.blur());
      await act(async () => late.resolve(ok(SENDABLE)));
      await waitFor(() => expect(button(/^Take in what changed/)).toHaveFocus());
    });
  });
});
