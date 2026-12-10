import {
  act, screen, waitFor, within,
} from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { Screen } from '@app';
import { appState, reviewingAppState } from '../../../../support/app-state';
import deferred from '../../../../support/deferred';
import fakeHttp, { ok, type Route } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import {
  ARCHIVE, DOWNLOAD, HEDGEHOG, LIST, OPEN, book, books, booksAt, held, heldAt, hit, hits,
  listing, recordsAt, refused,
} from '../../../../support/search-results';
import tipOf from '../../../../support/tips';

const OPENED = reviewingAppState({ folder: '/books/b1', name: 'b1' });

interface Options {
  desktop?: boolean;
  pick?: () => Promise<string | null>;
}

const show = (routes: Record<string, Route> = {}, options: Options = {}) => {
  const http = fakeHttp({
    [LIST]: listing(HEDGEHOG),
    [booksAt()]: books([book('b1'), book('b2')]),
    [heldAt(['b1', 'b2'])]: held(),
    ...routes,
  });

  const { desktop = true, pick = async () => '/books/b1' } = options;

  const view = renderApp(<Screen />, {
    http,
    state: appState({ desktop }),
    ...(desktop ? { desktop: { pick_folder: pick } } : {}),
  });

  return { ...view, http };
};

const find = () => screen.getByRole('button', { name: 'Find a book or a record…' });
const dialog = () => screen.getByRole('dialog', { name: 'Find in a repository' });
const field = () => screen.getByRole('searchbox');
const inDialog = () => within(dialog());

const open = async (routes: Record<string, Route> = {}, options: Options = {}) => {
  const view = show(routes, options);
  await view.user.click(find());

  return view;
};

const opened = async (routes: Record<string, Route> = {}, options: Options = {}) => {
  const view = await open(routes, options);
  await inDialog().findByText('Book b1');

  return view;
};

describe('the find dialog', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('opening and closing', () => {
    it('opens from Find on the home page and is not there before', async () => {
      const { user } = show();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await user.click(find());
      expect(dialog()).toBeInTheDocument();
    });

    it('opens with the empty search field focused, finding books', async () => {
      await open();
      expect(field()).toHaveFocus();
      expect(field()).toHaveValue('');
      expect(inDialog().getByRole('button', { name: 'Books' })).toHaveAttribute('aria-pressed', 'true');
      expect(inDialog().getByRole('button', { name: 'Records' })).toHaveAttribute('aria-pressed', 'false');
    });

    it('closes with Close, and the focus goes back to Find', async () => {
      const { user } = await opened();
      await user.click(inDialog().getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(find()).toHaveFocus();
    });

    it('closes with Escape', async () => {
      const { user } = await opened();
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('forgets what was typed and found when it is closed', async () => {
      const { user } = await opened({ [recordsAt('Дунай')]: hits([]) });
      await user.type(field(), 'Дунай');
      await user.click(inDialog().getByRole('button', { name: 'Records' }));
      await user.click(inDialog().getByRole('button', { name: 'Close' }));
      await user.click(find());
      expect(field()).toHaveValue('');
      expect(inDialog().getByRole('button', { name: 'Books' })).toHaveAttribute('aria-pressed', 'true');
    });

    it('a bug while downloading is reported and the dialog can be closed again', async () => {
      const bug = new Error('a bug');
      const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

      const { user } = await opened({
        [DOWNLOAD]: () => {
          throw bug;
        },
      });

      await user.click(inDialog().getAllByRole('button', { name: 'Download…' })[0]!);
      await waitFor(() => expect(reported).toHaveBeenCalledWith(bug));
      await waitFor(() => expect(inDialog().getByRole('button', { name: 'Close' })).toBeEnabled());
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('cannot be closed while a book downloads', async () => {
      const answer = deferred<RawAnswer>();
      const { user } = await opened({ [DOWNLOAD]: () => answer.promise });
      await user.click(inDialog().getAllByRole('button', { name: 'Download…' })[0]!);
      expect(inDialog().getByRole('button', { name: 'Close' })).toBeDisabled();
      await user.keyboard('{Escape}');
      expect(dialog()).toBeInTheDocument();
      await act(async () => answer.resolve(refused('Nope')));
    });
  });

  describe('the repository', () => {
    it('is not offered as a choice while there is only one', async () => {
      await opened();
      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    });

    it('is a choice among them all, each named with its address, when there are several', async () => {
      await opened({ [LIST]: listing(HEDGEHOG, ARCHIVE) });
      const choice = inDialog().getByRole('combobox', { name: 'Repository' });

      expect(within(choice).getAllByRole('option').map((option) => option.textContent))
        .toEqual(['Hedgehog (built-in)', 'Archive — https://ged.example.org']);
    });

    it('chosen, has its books searched', async () => {
      const { user } = await opened({
        [LIST]: listing(HEDGEHOG, ARCHIVE),
        [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
        [heldAt(['a1'], ARCHIVE.address)]: held(),
      });

      await user.selectOptions(inDialog().getByRole('combobox'), 'Archive — https://ged.example.org');
      expect(await inDialog().findByText('Book a1')).toBeInTheDocument();
    });

    it('cannot be changed while a book downloads', async () => {
      const answer = deferred<RawAnswer>();

      const { user } = await opened({
        [LIST]: listing(HEDGEHOG, ARCHIVE), [DOWNLOAD]: () => answer.promise,
      });

      await user.click(inDialog().getAllByRole('button', { name: 'Download…' })[0]!);
      expect(inDialog().getByRole('combobox', { name: 'Repository' })).toBeDisabled();
      await act(async () => answer.resolve(refused('Nope')));
    });

    it('says why the list could not be read and reads it again on Retry', async () => {
      let healthy = false;
      const { user } = await open({ [LIST]: () => (healthy ? listing(HEDGEHOG) : refused('Nope', 500)) });
      expect(await inDialog().findByRole('status')).toHaveTextContent('Nope.');
      healthy = true;
      await user.click(inDialog().getByRole('button', { name: 'Retry' }));
      expect(await inDialog().findByText('Book b1')).toBeInTheDocument();
    });
  });

  describe('searching', () => {
    it('finds the books for what is typed, after a pause in typing', async () => {
      const { user } = await opened({ [booksAt('Дунай')]: books([book('b3')]), [heldAt(['b3'])]: held() });
      await user.type(field(), 'Дунай');
      expect(await inDialog().findByText('Book b3')).toBeInTheDocument();
    });

    it('while it searches, says so in words for who hears the page, and draws the shape of the results', async () => {
      const found = deferred<RawAnswer>();
      await open({ [booksAt()]: () => found.promise, [heldAt(['b1'])]: held() });
      const status = await inDialog().findByRole('status');
      expect(status).toHaveTextContent('Searching…');
      expect(status.closest('.browse__status')).toHaveClass('browse__status--loading');
      expect(dialog().querySelector('.browse__skeleton')).toHaveClass('skeleton');
      expect(dialog().querySelector('.browse__results')).toHaveAttribute('aria-busy', 'true');
      await act(async () => found.resolve(books([book('b1')])));
      expect(await inDialog().findByText('Book b1')).toBeInTheDocument();
      expect(dialog().querySelector('.skeleton')).toBeNull();
      expect(dialog().querySelector('.browse__status')).not.toHaveClass('browse__status--loading');
      expect(dialog().querySelector('.browse__results')).toHaveAttribute('aria-busy', 'false');
    });

    it('draws the shape of the results while the repositories are read, too', async () => {
      const listed = deferred<RawAnswer>();
      await open({ [LIST]: () => listed.promise });
      expect(inDialog().getByRole('status')).toHaveTextContent('Loading…');
      expect(dialog().querySelector('.browse__skeleton')).toHaveClass('skeleton');
      await act(async () => listed.resolve(listing(HEDGEHOG)));
      expect(await inDialog().findByText('Book b1')).toBeInTheDocument();
      expect(dialog().querySelector('.skeleton')).toBeNull();
    });

    it('finds at once on Enter', async () => {
      vi.useFakeTimers();
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const { http } = show({ [booksAt('Дунай')]: books([book('b3')]), [heldAt(['b3'])]: held() });
      await user.click(find());
      await vi.advanceTimersByTimeAsync(0);
      await user.type(field(), 'Дунай{Enter}');
      await vi.advanceTimersByTimeAsync(0);
      const route = booksAt('Дунай');
      expect(http.calls.filter((call) => `${call.method} ${call.path}` === route)).toHaveLength(1);
      expect(inDialog().getByText('Book b3')).toBeInTheDocument();
    });

    it('says what the field is for in each mode, and takes at most 100 characters for records', async () => {
      const { user } = await opened({ [recordsAt('')]: hits([]) });
      expect(field()).toHaveAttribute('placeholder', 'Title, place or description');
      expect(field()).toHaveAttribute('maxlength', '200');
      await user.click(inDialog().getByRole('button', { name: 'Records' }));
      expect(field()).toHaveAttribute('placeholder', 'A name: Бугай Марія');
      expect(field()).toHaveAccessibleName('A name: Бугай Марія');
      expect(field()).toHaveAttribute('maxlength', '100');
      expect(field()).toHaveFocus();
    });

    it('shows a book with its summary, Download… and its tip', async () => {
      await opened();
      const item = inDialog().getByText('Book b1').closest('.browse__item') as HTMLElement;
      expect(item.querySelector('.book-summary__line')).toHaveTextContent('Домоткань · 1946');

      expect(tipOf(within(item).getByRole('button', { name: 'Download…' })))
        .toBe('Choose a folder for this book; it opens once it is there');
    });

    it('offers Open on a book already in a recent folder', async () => {
      await open({ [heldAt(['b1', 'b2'])]: held('b2') });
      const item = (await inDialog().findByText('Book b2')).closest('.browse__item') as HTMLElement;
      expect(await within(item).findByRole('button', { name: 'Open' })).toBeInTheDocument();
      const other = inDialog().getByText('Book b1').closest('.browse__item') as HTMLElement;
      expect(within(other).queryByRole('button', { name: 'Open' })).not.toBeInTheDocument();
    });

    it('says what went wrong, as an error, with Retry when trying again may help', async () => {
      await open({ [booksAt()]: refused('the repository cannot be reached', 502) });
      const status = await inDialog().findByText('The repository cannot be reached.');
      expect(status.closest('.browse__status')).toHaveClass('browse__status--error');
      expect(inDialog().getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    });

    it('says there is nothing found, not as an error and without Retry', async () => {
      await open({ [booksAt()]: books([]) });
      const status = await inDialog().findByText('This repository has no books yet.');
      expect(status.closest('.browse__status')).not.toHaveClass('browse__status--error');
      expect(inDialog().queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    });

    it('shows the records of a name grouped under their book', async () => {
      const { user } = await opened({
        [recordsAt('Дунай')]: hits([hit('b1', 'r1'), hit('b1', 'r2')]), [heldAt(['b1'])]: held(),
      });

      await user.type(field(), 'Дунай');
      await user.click(inDialog().getByRole('button', { name: 'Records' }));
      const group = (await inDialog().findByText('Book b1')).closest('.browse__group') as HTMLElement;
      expect(group.querySelector('.browse__group-detail')).toHaveTextContent('Домоткань · 1946–1947');
      expect(group.querySelectorAll('.browse__hit')).toHaveLength(2);
    });

    it('says when the hits stop at the most a search shows', async () => {
      const many = Array.from({ length: 200 }, (_, at) => hit('b1', `r${at}`));
      const { user } = await opened({ [recordsAt('Дунай')]: hits(many), [heldAt(['b1'])]: held() });
      await user.type(field(), 'Дунай');
      await user.click(inDialog().getByRole('button', { name: 'Records' }));
      expect(await inDialog().findByText('Showing the first 200: narrow the search.')).toBeVisible();
    });
  });

  describe('more results', () => {
    const paged = {
      [booksAt()]: books([book('b1')], 'c2'),
      [heldAt(['b1'])]: held(),
      [heldAt(['b2'])]: held(),
    };

    it('are loaded on Load more, which goes with the last page', async () => {
      const { user } = await opened({ ...paged, [booksAt('', 'c2')]: books([book('b2')]) });
      await user.click(inDialog().getByRole('button', { name: 'Load more' }));
      expect(await inDialog().findByText('Book b2')).toBeInTheDocument();
      expect(inDialog().queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    });

    it('say they are loading while they are', async () => {
      const page = deferred<RawAnswer>();
      const { user } = await opened({ ...paged, [booksAt('', 'c2')]: () => page.promise });
      await user.click(inDialog().getByRole('button', { name: 'Load more' }));
      const more = inDialog().getByRole('button', { name: 'Loading…' });
      expect(more).toBeDisabled();
      expect(more.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
      expect(dialog().querySelector('.skeleton')).toBeNull();
      await act(async () => page.resolve(books([book('b2')])));
      await waitFor(() => expect(dialog().querySelector('.spinner')).toBeNull());
    });

    it('cannot be asked for while a book downloads', async () => {
      const answer = deferred<RawAnswer>();
      const { user } = await opened({ ...paged, [DOWNLOAD]: () => answer.promise });
      await user.click(inDialog().getByRole('button', { name: 'Download…' }));
      expect(inDialog().getByRole('button', { name: 'Load more' })).toBeDisabled();
      await act(async () => answer.resolve(refused('Nope')));
    });

    it('take the focus to the first book they brought when Load more goes', async () => {
      const { user } = await opened({ ...paged, [booksAt('', 'c2')]: books([book('b2')]) });
      await user.click(inDialog().getByRole('button', { name: 'Load more' }));
      const item = (await inDialog().findByText('Book b2')).closest('.browse__item') as HTMLElement;
      await waitFor(() => expect(within(item).getByRole('button', { name: 'Download…' })).toHaveFocus());
    });
  });

  describe('getting a book', () => {
    it('opens the review page once the book is downloaded', async () => {
      const { user } = await opened({ [DOWNLOAD]: ok(OPENED) });
      await user.click(inDialog().getAllByRole('button', { name: 'Download…' })[0]!);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(document.querySelector('.review')).toBeInTheDocument();
    });

    it('opens the review page for a book opened from its recent folder', async () => {
      const { user } = await open({ [heldAt(['b1', 'b2'])]: held('b1'), [OPEN]: ok(OPENED) });
      await user.click(await inDialog().findByRole('button', { name: 'Open' }));
      await waitFor(() => expect(document.querySelector('.review')).toBeInTheDocument());
    });

    it('says the book is downloading, and every control waits', async () => {
      const answer = deferred<RawAnswer>();
      const { user } = await opened({ [DOWNLOAD]: () => answer.promise });
      await user.click(inDialog().getAllByRole('button', { name: 'Download…' })[0]!);
      const downloading = inDialog().getByRole('button', { name: 'Downloading…' });
      expect(downloading).toBeDisabled();
      expect(downloading.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
      expect(dialog().querySelectorAll('.spinner')).toHaveLength(1);
      expect(field()).toBeDisabled();
      expect(inDialog().getByRole('button', { name: 'Records' })).toBeDisabled();
      await act(async () => answer.resolve(refused('Nope')));
    });

    it('says under the book why its download failed', async () => {
      const { user } = await opened({ [DOWNLOAD]: refused('this folder already holds a book') });
      await user.click(inDialog().getAllByRole('button', { name: 'Download…' })[0]!);
      const item = inDialog().getByText('Book b1').closest('.browse__item') as HTMLElement;
      expect(await within(item).findByText(/^This folder already holds a book\. Choose/)).toBeVisible();
    });

    it('says outside the desktop window that downloading needs the desktop app', async () => {
      const { user } = await opened({}, { desktop: false });
      expect(inDialog().getByText('Downloading needs the desktop app.')).not.toBeVisible();
      await user.click(inDialog().getAllByRole('button', { name: 'Download…' })[0]!);
      expect(inDialog().getByText('Downloading needs the desktop app.')).toBeVisible();
    });
  });
});
