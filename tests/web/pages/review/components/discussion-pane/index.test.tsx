import {
  act, fireEvent, screen, waitFor, within,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { DiscussionProvider } from '@contexts/discussion';
import { SyncProvider } from '@contexts/sync';
import type { Comment, Discussion } from '@typings/discussion';
import DiscussionPane from '@pages/review/components/discussion-pane';
import RepositoryBar from '@pages/review/components/repository-bar';
import deferred from '../../../../support/deferred';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import runningAnimations from '../../../../support/running-animations';
import { linked } from '../../../../support/sync-views';

const OLENA = { id: 'a1', name: 'Olena' };
const BOHDAN = { id: 'b1', name: 'Bohdan' };
const SEED = { id: 's1', name: 'Seed' };

const comment = (id: string, more: Partial<Comment> = {}): Comment => ({
  id,
  parent: null,
  author: BOHDAN,
  at: '2026-12-01T10:00:00Z',
  text: `Text ${id}`,
  mentions: [],
  via: 'app',
  removed: false,
  ...more,
});

const discussion = (more: Partial<Discussion> = {}): Discussion => ({
  comments: [
    comment('c1', { text: 'Is it 1946, @Seed?', mentions: [SEED] }),
    comment('c2', { parent: 'c1', author: SEED, via: 'email' }),
    comment('c3', { author: OLENA }),
  ],
  people: [SEED, BOHDAN, OLENA],
  count: 3,
  unread: 1,
  me: { ...OLENA, role: 'contributor' },
  ...more,
});

const mount = (routes: Readonly<Record<string, Route>> = {}, view = linked()) => mountReview(
  <SyncProvider>
    <DiscussionProvider>
      <RepositoryBar />
      <DiscussionPane />
    </DiscussionProvider>
  </SyncProvider>,
  {
    routes: {
      'GET /api/books/a/sync': ok(view),
      'POST /api/books/a/sync/check': ok(view),
      'GET /api/repositories': ok({ repositories: [] }),
      'GET /api/books/a/discussion/summary': ok({ count: 3, unread: 1 }),
      'GET /api/books/a/discussion': ok(discussion()),
      'POST /api/books/a/discussion/read': ok({ count: 3, unread: 0 }),
      ...routes,
    },
  },
);

const open = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /^Discussion/ }));

  return screen.findByRole('region', { name: 'Discussion · Births 1946' });
};

const items = () => [...document.querySelectorAll<HTMLElement>('.discussion__comment')];
const input = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: /Write a comment/ });

const type = (area: HTMLTextAreaElement, text: string) => {
  const end = text.length;
  fireEvent.input(area, { target: { value: text, selectionStart: end, selectionEnd: end } });
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => run());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the bar\'s discussion button', () => {
  it('shows the count of comments, and a dot while some are new', async () => {
    await mount();
    const button = await screen.findByRole('button', { name: 'Discussion · 1 new comment' });
    expect(button).toHaveTextContent('3');
    expect(button.querySelector('.repository-bar__dot')).not.toHaveAttribute('hidden');
  });

  it('shows no count and no dot for a discussion with nothing new', async () => {
    await mount({ 'GET /api/books/a/discussion/summary': ok({ count: 0, unread: null }) });
    const button = await screen.findByRole('button', { name: 'Discussion' });
    expect(button.querySelector('.repository-bar__talk-count')).toHaveAttribute('hidden');
    expect(button.querySelector('.repository-bar__dot')).toHaveAttribute('hidden');
  });

  it('is not there for a local book', async () => {
    const { http } = await mount({}, { ...linked(), repository: null });
    expect(screen.queryByRole('button', { name: /^Discussion/ })).toBeNull();
    expect(http.calls.some((call) => call.path.includes('discussion'))).toBe(false);
  });
});

describe('the discussion', () => {
  it('opens in the pane, its button pressed, and the button closes it again', async () => {
    await mount();
    await open();
    const button = screen.getByRole('button', { name: /^Discussion/ });
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByRole('region', { name: /^Discussion/ })).toBeNull());
    expect(button).toHaveAttribute('aria-pressed', 'false');
  });

  it('closed where its exit is animated, a copy nothing can reach stays until the animation ends', async () => {
    await mount();
    await open();
    const animations = runningAnimations((element) => element.matches('.discussion'));
    fireEvent.click(screen.getByRole('button', { name: /^Discussion/ }));
    await waitFor(() => expect(screen.queryByRole('region', { name: /^Discussion/ })).toBeNull());
    const copy = document.querySelector('.discussion');
    expect(copy).toHaveAttribute('data-closing');
    expect(copy).toHaveAttribute('inert');
    expect(copy).toHaveAttribute('aria-hidden', 'true');
    await animations.end();
    animations.remove();
    expect(document.querySelector('.discussion')).toBeNull();
  });

  it('opened again while the copy of it fades, it is the one discussion there, and the copy still leaves', async () => {
    await mount();
    await open();
    const animations = runningAnimations((element) => element.matches('.discussion'));
    fireEvent.click(screen.getByRole('button', { name: /^Discussion/ }));
    await waitFor(() => expect(screen.queryByRole('region', { name: /^Discussion/ })).toBeNull());
    const pane = await open();
    expect(screen.getAllByRole('region', { name: /^Discussion/ })).toEqual([pane]);
    expect(pane).not.toHaveAttribute('data-closing');
    expect(document.querySelectorAll('.discussion[data-closing]')).toHaveLength(1);
    await animations.end();
    animations.remove();
    expect([...document.querySelectorAll('.discussion')]).toEqual([pane]);
  });

  it('marks its keys as its own, so the review\'s shortcuts leave them alone', async () => {
    await mount();
    expect(await open()).toHaveAttribute('data-own-keys');
  });

  it('says it is loading, over the shape of its comments, until the discussion is read', async () => {
    const held = deferred<RawAnswer>();
    await mount({ 'GET /api/books/a/discussion': () => held.promise });
    const pane = await open();
    expect(pane.querySelector('.discussion__list')).toHaveAttribute('aria-busy', 'true');
    expect(pane.closest('[aria-busy="true"]')).toBeNull();
    expect(pane).not.toHaveAttribute('aria-busy');
    expect(within(pane).getByRole('status')).toHaveTextContent('Loading…');
    expect(within(pane).getByRole('status')).toHaveClass('skeleton', 'discussion__skeleton');
    await act(async () => held.resolve(ok(discussion())));
    await waitFor(() => expect(items()).toHaveLength(3));
    expect(pane.querySelector('.skeleton')).toBeNull();
    expect(pane.querySelector('.discussion__list')).toHaveAttribute('aria-busy', 'false');
  });

  it('draws the threads, marks what is new and what came by e-mail, then marks it read', async () => {
    const { http } = await mount();
    await open();
    await waitFor(() => expect(items()).toHaveLength(3));
    expect(items().map((li) => li.dataset.comment)).toEqual(['c1', 'c2', 'c3']);
    expect(items()[1]).toHaveStyle({ '--depth': '1' });
    expect(within(items()[0]!).getByText('@Seed')).toHaveClass('discussion__mention');
    expect(within(items()[1]!).getByText('by e-mail')).not.toHaveAttribute('hidden');
    expect(items()[1]).toHaveClass('discussion__comment--fresh');
    expect(items()[2]).not.toHaveClass('discussion__comment--fresh');
    await waitFor(() => expect(http.calls).toContainEqual({ method: 'POST', path: '/api/books/a/discussion/read', body: { comment: 'c3' } }));
    expect(await screen.findByRole('button', { name: 'Discussion' })).toBeInTheDocument();
  });

  it('writes a comment with the people it tags, picked after @', async () => {
    const written = comment('c4', { author: OLENA, text: 'See @Seed ', mentions: [SEED] });
    const { http } = await mount({ 'POST /api/books/a/discussion': ok(written) });
    await open();
    await waitFor(() => expect(items()).toHaveLength(3));
    const area = input();
    type(area, 'See @Se');
    const pick = await screen.findByRole('option', { name: 'Seed' });
    fireEvent.mouseDown(pick);
    expect(area.value).toBe('See @Seed ');
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    await waitFor(() => expect(items()).toHaveLength(4));

    expect(http.calls).toContainEqual({
      method: 'POST', path: '/api/books/a/discussion', body: { text: 'See @Seed ', parent: null, mentions: ['s1'] },
    });

    await waitFor(() => expect(area.value).toBe(''));
    expect(screen.getByRole('button', { name: /^Discussion/ })).toHaveTextContent('4');
  });

  it('while a comment is sent, the button of the composer it was written in shows a spinner, and no other', async () => {
    const sent = deferred<RawAnswer>();
    await mount({ 'POST /api/books/a/discussion': () => sent.promise });
    await open();
    await waitFor(() => expect(items()).toHaveLength(3));
    fireEvent.click(within(items()[1]!).getByRole('button', { name: 'Reply' }));
    type(input(), 'Hello');
    const send = screen.getByRole('button', { name: 'Comment' });
    fireEvent.click(send);
    await waitFor(() => expect(send.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true'));
    expect(send).toBeDisabled();
    expect(within(items()[1]!).getByRole('button', { name: 'Reply' }).querySelector('.spinner')).toBeNull();
    await act(async () => sent.resolve(ok(comment('c4', { author: OLENA, text: 'Hello' }))));
    await waitFor(() => expect(items()).toHaveLength(4));
    expect(document.querySelector('.discussion .spinner')).toBeNull();
  });

  it('answers a comment under it', async () => {
    const written = comment('c5', { author: OLENA, parent: 'c2', text: 'Thanks' });
    const { http } = await mount({ 'POST /api/books/a/discussion': ok(written) });
    await open();
    await waitFor(() => expect(items()).toHaveLength(3));
    fireEvent.click(within(items()[1]!).getByRole('button', { name: 'Reply' }));
    const reply = within(items()[1]!).getByRole<HTMLTextAreaElement>('textbox', { name: 'Write a reply…' });
    type(reply, 'Thanks');
    fireEvent.click(within(items()[1]!).getByRole('button', { name: 'Reply' }));
    await waitFor(() => expect(items().map((li) => li.dataset.comment)).toEqual(['c1', 'c2', 'c5', 'c3']));

    expect(http.calls.find((call) => call.method === 'POST' && call.path === '/api/books/a/discussion')?.body)
      .toEqual({ text: 'Thanks', parent: 'c2', mentions: [] });

    expect(items()[2]).toHaveStyle({ '--depth': '2' });
  });

  it('lets the author remove their own comment, after asking', async () => {
    const { http } = await mount({ 'DELETE /api/books/a/discussion/c3': ok({}) });
    await open();
    await waitFor(() => expect(items()).toHaveLength(3));
    expect(within(items()[0]!).queryByRole('button', { name: 'Remove' })).toBeNull();
    fireEvent.click(within(items()[2]!).getByRole('button', { name: 'Remove' }));
    expect(within(items()[2]!).getByText('Remove this comment?')).toBeInTheDocument();
    fireEvent.click(within(items()[2]!).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(within(items()[2]!).getByText('This comment was removed.')).toBeInTheDocument());
    expect(http.calls).toContainEqual({ method: 'DELETE', path: '/api/books/a/discussion/c3', body: undefined });
  });

  it('asks to sign in before the first comment of someone signed out', async () => {
    await mount({
      'GET /api/books/a/discussion': ok(discussion({ me: null, unread: null })),
      'GET /api/books/a/discussion/summary': ok({ count: 3, unread: null }),
    }, linked({ signedIn: false }));

    await open();
    await waitFor(() => expect(items()).toHaveLength(3));
    expect(screen.getByText('You will be asked to sign in to the repository to comment.')).toBeVisible();
    expect(within(items()[2]!).queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('says why a comment was not written, and keeps its text', async () => {
    await mount({
      'POST /api/books/a/discussion': { status: 502, payload: { error: 'the repository cannot be reached' } },
    });

    await open();
    await waitFor(() => expect(items()).toHaveLength(3));
    const area = input();
    type(area, 'Hello');
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The repository cannot be reached.');
    expect(area.value).toBe('Hello');
  });

  it('says what went wrong when it cannot be read, and reads it again', async () => {
    let turn = 0;

    await mount({
      'GET /api/books/a/discussion': () => {
        turn += 1;

        return turn === 1 ? { status: 410, payload: { error: 'gone', code: 'book_removed' } } : ok(discussion());
      },
    });

    await open();
    expect(await screen.findByText(/its discussion is no longer there/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(items()).toHaveLength(3));
  });

  it('reading it again after a failure shows no skeleton above the comments already there', async () => {
    let turn = 0;
    const again = deferred<RawAnswer>();

    await mount({
      'GET /api/books/a/discussion': () => {
        turn += 1;

        if (turn === 1) {
          return ok(discussion({ me: null, unread: null }));
        }

        return turn === 2 ? { status: 502, payload: { error: 'the repository cannot be reached' } } : again.promise;
      },
      'POST /api/books/a/discussion': ok(comment('c4', { author: OLENA, text: 'Hello' })),
    });

    await open();
    await waitFor(() => expect(items()).toHaveLength(3));
    type(input(), 'Hello');
    fireEvent.click(screen.getByRole('button', { name: 'Comment' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(document.querySelector('.discussion__list')).toHaveAttribute('aria-busy', 'true');
    expect(document.querySelector('.skeleton')).toBeNull();
    expect(items().length).toBeGreaterThanOrEqual(3);
    await act(async () => again.resolve(ok(discussion())));
    await waitFor(() => expect(document.querySelector('.discussion__list')).toHaveAttribute('aria-busy', 'false'));
  });

  it('closes on Escape, but first closes the people to mention', async () => {
    await mount();
    await open();
    await waitFor(() => expect(items()).toHaveLength(3));
    const area = input();
    area.focus();
    type(area, '@');
    expect(screen.getByRole('listbox', { name: 'People to mention' })).not.toHaveAttribute('hidden');

    act(() => {
      fireEvent.keyDown(area, { key: 'Escape' });
    });

    expect(document.querySelector('.discussion__picker')).toHaveAttribute('hidden');
    expect(screen.getByRole('region', { name: /^Discussion/ })).toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(area, { key: 'Escape' });
    });

    await waitFor(() => expect(screen.queryByRole('region', { name: /^Discussion/ })).toBeNull());
  });
});
