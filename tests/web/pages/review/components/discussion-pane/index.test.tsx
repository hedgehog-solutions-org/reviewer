import { act, fireEvent, waitFor } from '@testing-library/preact';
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
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import { type Route, ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';
import runningAnimations from '../../../../support/running-animations';
import { linked } from '../../../../support/sync-views';
import tipOf from '../../../../support/tips';
import { t, tc } from '../../../../support/words';

const OLENA = { id: 'a1', name: 'Olena' };
const BOHDAN = { id: 'b1', name: 'Bohdan' };
const SEED = { id: 's1', name: 'Seed' };
const BOOK_TITLE = 'Births 1946';
const MENTION = `@${SEED.name}`;
const QUESTION = `Is it 1946, ${MENTION}?`;
const WRITTEN = `See ${MENTION} `;
const REFUSAL = 'the repository cannot be reached';
const REFUSAL_SAID = 'The repository cannot be reached.';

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
    comment('c1', { text: QUESTION, mentions: [SEED] }),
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

const button = () => getElement('.repository-bar__button--discussion');

const shownButton = async () => {
  await waitFor(() => expect(button()).toBeVisible());

  return button();
};

const open = async () => {
  fireEvent.click(await shownButton());

  return findElement('.discussion');
};

const items = () => allElements('.discussion__comment');
const input = () => getElement<HTMLTextAreaElement>('.discussion__foot .discussion__input');
const send = () => getElement('.discussion__foot .discussion__send');
const replyOf = (item: HTMLElement) => getElement('.discussion__action--reply', item);
const failure = () => getElement('.discussion__status--failure');
const retry = () => getElement('.discussion__action', failure());
const unread = (count: number) => `${t('discussionOpenTitle')} · ${tc(count, 'discussionUnread', { count })}`;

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

describe('<DiscussionPane>', () => {
  describe('the bar\'s discussion button', () => {
    it('shows no count and no dot for a discussion with nothing new', async () => {
      await mount({ 'GET /api/books/a/discussion/summary': ok({ count: 0, unread: null }) });
      await shownButton();
      expect(tipOf(button())).toBe(t('discussionOpenTitle'));
      expect(button()).toHaveAccessibleName(t('discussionOpenTitle'));
      expect(getElement('.repository-bar__talk-count', button())).toHaveAttribute('hidden');
      expect(getElement('.repository-bar__dot', button())).toHaveAttribute('hidden');
    });

    it('is not there for a local book', async () => {
      const { http } = await mount({}, { ...linked(), repository: null });
      await waitFor(() => expect(getElement('.repository-bar__button--publish')).toBeVisible());
      expect(button()).toHaveAttribute('hidden');
      expect(http.calls.some((call) => call.path.includes('discussion'))).toBe(false);
    });
  });

  describe('the discussion', () => {
    it('opens in the pane, its button pressed, its keys its own, and the button closes it again', async () => {
      await mount();
      const pane = await open();
      expect(pane).toHaveAttribute('data-own-keys');
      expect(getElement('.discussion__title', pane).textContent).toBe(t('discussionTitle', { book: BOOK_TITLE }));
      expect(pane).toHaveAccessibleName(t('discussionTitle', { book: BOOK_TITLE }));
      expect(button()).toHaveAttribute('aria-pressed', 'true');
      expect(queryElement('.dialog')).toBeNull();
      fireEvent.click(button());
      await waitFor(() => expect(queryElement('.discussion')).toBeNull());
      expect(button()).toHaveAttribute('aria-pressed', 'false');
    });

    it('closed where its exit is animated, a copy nothing can reach stays until the animation ends', async () => {
      await mount();
      await open();
      const animations = runningAnimations((element) => element.matches('.discussion'));
      fireEvent.click(button());
      await waitFor(() => expect(queryElement('.discussion')).toBeNull());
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
      fireEvent.click(button());
      await waitFor(() => expect(queryElement('.discussion')).toBeNull());
      const pane = await open();
      expect(allElements('.discussion')).toEqual([pane]);
      expect(pane).not.toHaveAttribute('data-closing');
      expect(document.querySelectorAll('.discussion[data-closing]')).toHaveLength(1);
      await animations.end();
      animations.remove();
      expect([...document.querySelectorAll('.discussion')]).toEqual([pane]);
    });

    it('says it is loading, over the shape of its comments, until the discussion is read', async () => {
      const held = deferred<RawAnswer>();
      await mount({ 'GET /api/books/a/discussion': () => held.promise });
      const pane = await open();
      expect(getElement('.discussion__list', pane)).toHaveAttribute('aria-busy', 'true');
      expect(pane.closest('[aria-busy="true"]')).toBeNull();
      expect(pane).not.toHaveAttribute('aria-busy');
      const skeleton = getElement('.skeleton', pane);
      await waitFor(() => expect(getElement('.skeleton__label', skeleton).textContent).toBe(t('logLoading')));
      expect(skeleton).toHaveAttribute('role', 'status');
      expect(skeleton).toHaveClass('discussion__skeleton');
      await act(async () => held.resolve(ok(discussion())));
      await waitFor(() => expect(items()).toHaveLength(3));
      expect(queryElement('.skeleton', pane)).toBeNull();
      expect(getElement('.discussion__list', pane)).toHaveAttribute('aria-busy', 'false');
    });

    it('shows the count of comments and a dot while some are new, draws the threads, marks what is new and what came by e-mail, then marks it read', async () => {
      const { http } = await mount();
      await shownButton();
      await waitFor(() => expect(tipOf(button())).toBe(unread(1)));
      expect(button()).toHaveAccessibleName(unread(1));
      expect(getElement('.repository-bar__talk-count', button()).textContent).toBe('3');
      expect(getElement('.repository-bar__dot', button())).not.toHaveAttribute('hidden');
      await open();
      await waitFor(() => expect(items()).toHaveLength(3));
      expect(items().map((li) => li.dataset.comment)).toEqual(['c1', 'c2', 'c3']);
      expect(items()[1]).toHaveStyle({ '--depth': '1' });
      expect(getElement('.discussion__mention', items()[0]).textContent).toBe(MENTION);
      expect(getElement('.discussion__via', items()[1])).not.toHaveAttribute('hidden');
      expect(items()[1]).toHaveClass('discussion__comment--fresh');
      expect(items()[2]).not.toHaveClass('discussion__comment--fresh');
      await waitFor(() => expect(http.calls).toContainEqual({ method: 'POST', path: '/api/books/a/discussion/read', body: { comment: 'c3' } }));
      await waitFor(() => expect(tipOf(button())).toBe(t('discussionOpenTitle')));
    });

    it('writes a comment with the people it tags, picked after @', async () => {
      const written = comment('c4', { author: OLENA, text: WRITTEN, mentions: [SEED] });
      const { http } = await mount({ 'POST /api/books/a/discussion': ok(written) });
      await open();
      await waitFor(() => expect(items()).toHaveLength(3));
      const area = input();
      expect(area).toHaveAccessibleName(t('discussionPlaceholder'));
      expect(send()).toHaveAccessibleName(t('discussionSend'));
      type(area, 'See @Se');
      const pick = await findElement('.discussion__pick');
      expect(getElement('.discussion__picker')).toHaveAccessibleName(t('discussionTagTitle'));
      expect(pick.textContent).toBe(SEED.name);
      fireEvent.mouseDown(pick);
      expect(area.value).toBe(WRITTEN);
      fireEvent.click(send());
      await waitFor(() => expect(items()).toHaveLength(4));

      expect(http.calls).toContainEqual({
        method: 'POST', path: '/api/books/a/discussion', body: { text: WRITTEN, parent: null, mentions: ['s1'] },
      });

      await waitFor(() => expect(area.value).toBe(''));
      expect(getElement('.repository-bar__talk-count', button()).textContent).toBe('4');
    });

    it('while a comment is sent, the button of the composer it was written in shows a spinner, and no other', async () => {
      const sent = deferred<RawAnswer>();
      await mount({ 'POST /api/books/a/discussion': () => sent.promise });
      await open();
      await waitFor(() => expect(items()).toHaveLength(3));
      fireEvent.click(replyOf(items()[1]!));
      type(input(), 'Hello');
      const sending = send();
      fireEvent.click(sending);
      await waitFor(() => expect(getElement('.spinner', sending)).toHaveAttribute('aria-hidden', 'true'));
      expect(sending).toBeDisabled();
      expect(queryElement('.spinner', getElement('.discussion__send', items()[1]))).toBeNull();
      await act(async () => sent.resolve(ok(comment('c4', { author: OLENA, text: 'Hello' }))));
      await waitFor(() => expect(items()).toHaveLength(4));
      expect(queryElement('.discussion .spinner')).toBeNull();
    });

    it('answers a comment under it', async () => {
      const written = comment('c5', { author: OLENA, parent: 'c2', text: 'Thanks' });
      const { http } = await mount({ 'POST /api/books/a/discussion': ok(written) });
      await open();
      await waitFor(() => expect(items()).toHaveLength(3));
      expect(replyOf(items()[1]!)).toHaveAccessibleName(t('discussionReply'));
      fireEvent.click(replyOf(items()[1]!));
      const reply = getElement<HTMLTextAreaElement>('.discussion__input', items()[1]);
      expect(reply).toHaveAccessibleName(t('discussionReplyPlaceholder'));
      type(reply, 'Thanks');
      fireEvent.click(getElement('.discussion__send', items()[1]));
      await waitFor(() => expect(items().map((li) => li.dataset.comment)).toEqual(['c1', 'c2', 'c5', 'c3']));

      expect(http.calls.find((call) => call.method === 'POST' && call.path === '/api/books/a/discussion')?.body)
        .toEqual({ text: 'Thanks', parent: 'c2', mentions: [] });

      expect(items()[2]).toHaveStyle({ '--depth': '2' });
    });

    it('lets the author remove their own comment, after asking', async () => {
      const { http } = await mount({ 'DELETE /api/books/a/discussion/c3': ok({}) });
      await open();
      await waitFor(() => expect(items()).toHaveLength(3));
      expect(queryElement('.discussion__action--remove', items()[0])).toBeNull();
      expect(getElement('.discussion__action--remove', items()[2])).toHaveAccessibleName(t('discussionRemove'));
      fireEvent.click(getElement('.discussion__action--remove', items()[2]));
      expect(getElement('.discussion__confirm', items()[2])).toHaveTextContent(t('discussionRemoveAsk'));
      fireEvent.click(getElement('.discussion__action--danger', items()[2]));
      await waitFor(() => expect(getElement('.discussion__text--removed', items()[2]).textContent).toBe(t('discussionRemoved')));
      expect(http.calls).toContainEqual({ method: 'DELETE', path: '/api/books/a/discussion/c3', body: undefined });
    });

    it('asks to sign in before the first comment of someone signed out', async () => {
      await mount({
        'GET /api/books/a/discussion': ok(discussion({ me: null, unread: null })),
        'GET /api/books/a/discussion/summary': ok({ count: 3, unread: null }),
      }, linked({ signedIn: false }));

      await open();
      await waitFor(() => expect(items()).toHaveLength(3));
      const hint = getElement('.discussion__foot > .discussion__hint');
      expect(hint).toBeVisible();
      expect(hint.textContent).toBe(t('discussionSignInHint'));
      expect(queryElement('.discussion__action--remove', items()[2])).toBeNull();
    });

    it('says why a comment was not written, and keeps its text', async () => {
      await mount({
        'POST /api/books/a/discussion': { status: 502, payload: { error: REFUSAL } },
      });

      await open();
      await waitFor(() => expect(items()).toHaveLength(3));
      const area = input();
      type(area, 'Hello');
      fireEvent.click(send());
      await waitFor(() => expect(getElement('.discussion__error').textContent).toBe(REFUSAL_SAID));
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
      await waitFor(() => expect(failure()).toHaveTextContent(t('discussionBookRemoved')));
      fireEvent.click(retry());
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

          return turn === 2 ? { status: 502, payload: { error: REFUSAL } } : again.promise;
        },
        'POST /api/books/a/discussion': ok(comment('c4', { author: OLENA, text: 'Hello' })),
      });

      await open();
      await waitFor(() => expect(items()).toHaveLength(3));
      type(input(), 'Hello');
      fireEvent.click(send());
      await waitFor(() => expect(failure()).toBeVisible());
      fireEvent.click(retry());
      expect(getElement('.discussion__list')).toHaveAttribute('aria-busy', 'true');
      expect(queryElement('.skeleton')).toBeNull();
      expect(items().length).toBeGreaterThanOrEqual(3);
      await act(async () => again.resolve(ok(discussion())));
      await waitFor(() => expect(getElement('.discussion__list')).toHaveAttribute('aria-busy', 'false'));
    });

    it('closes on Escape, but first closes the people to mention', async () => {
      await mount();
      await open();
      await waitFor(() => expect(items()).toHaveLength(3));
      const area = input();
      area.focus();
      type(area, '@');
      expect(getElement('.discussion__picker')).not.toHaveAttribute('hidden');

      act(() => {
        fireEvent.keyDown(area, { key: 'Escape' });
      });

      expect(getElement('.discussion__picker')).toHaveAttribute('hidden');
      expect(getElement('.discussion')).toBeInTheDocument();

      act(() => {
        fireEvent.keyDown(area, { key: 'Escape' });
      });

      await waitFor(() => expect(queryElement('.discussion')).toBeNull());
    });
  });
});
