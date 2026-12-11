import { act, waitFor } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { Screen } from '@app';
import { SearchMode } from '@models/search/browse-model';
import { appState, reviewingAppState } from '../../../../support/app-state';
import deferred from '../../../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import fakeHttp, { ok, type Route } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import {
  ARCHIVE, DOWNLOAD, HEDGEHOG, LIST, OPEN, book, books, booksAt, held, heldAt, hit, hits,
  listing, recordsAt, refused,
} from '../../../../support/search-results';
import tipOf from '../../../../support/tips';
import { t } from '../../../../support/words';

const OPENED = reviewingAppState({ folder: '/books/b1', name: 'b1' });
const QUERY = 'Дунай';
const SUMMARY_LINE = 'Домоткань · 1946';
const RECORDS_DETAIL = 'Домоткань · 1946–1947';
const REFUSAL = 'Nope';
const REFUSAL_SENTENCE = 'Nope.';
const FOLDER_REFUSAL = 'this folder already holds a book';
const FOLDER_REFUSAL_SENTENCE = 'This folder already holds a book.';
const CAP = 200;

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

const find = () => getElement('.welcome__action--find');
const dialog = () => getElement('.dialog.browse');

const inDialog = <E extends Element = HTMLElement>(selector: string) => (
  getElement<E>(selector, dialog())
);

const field = () => getElement<HTMLInputElement>('.browse__search');
const closeButton = () => inDialog('.browse__close');
const modeButton = (mode: SearchMode) => inDialog(`.browse__mode[data-mode="${mode}"]`);
const items = () => allElements('.browse__item');
const downloads = () => allElements('.browse__download');
const titleOf = (id: string) => book(id).title;

const titles = () => (
  allElements('.browse__item .book-summary__title').map((title) => title.textContent)
);

const statusText = () => inDialog('.browse__status-text');
const dialogGone = () => expect(queryElement('.dialog')).toBeNull();

const listed = (...ids: string[]) => waitFor(() => (
  expect(titles()).toEqual(ids.map(titleOf))
));

const open = async (routes: Record<string, Route> = {}, options: Options = {}) => {
  const view = show(routes, options);
  await view.user.click(find());

  return view;
};

const opened = async (routes: Record<string, Route> = {}, options: Options = {}) => {
  const view = await open(routes, options);
  await waitFor(() => expect(titles()).toContain(titleOf('b1')));

  return view;
};

describe('<BrowseDialog>', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('opening and closing', () => {
    it('opens from Find on the home page, and is not there before, with the empty search field focused, finding books', async () => {
      const { user } = show();
      expect(queryElement('.dialog')).toBeNull();
      await user.click(find());
      expect(dialog()).toHaveAccessibleName(t('browseTitle'));
      expect(find()).toHaveAccessibleName(t('findBook'));
      expect(field()).toHaveFocus();
      expect(field()).toHaveAccessibleName(t('browseSearch'));
      expect(field()).toHaveValue('');
      expect(modeButton(SearchMode.Books)).toHaveAccessibleName(t('searchBooks'));
      expect(modeButton(SearchMode.Records)).toHaveAccessibleName(t('searchRecords'));
      expect(closeButton()).toHaveAccessibleName(t('close'));
      expect(modeButton(SearchMode.Books)).toHaveAttribute('aria-pressed', 'true');
      expect(modeButton(SearchMode.Records)).toHaveAttribute('aria-pressed', 'false');
    });

    it('closes with Close, and the focus goes back to Find', async () => {
      const { user } = await opened();
      await user.click(closeButton());
      dialogGone();
      expect(find()).toHaveFocus();
    });

    it('closes with Escape', async () => {
      const { user } = await opened();
      await user.keyboard('{Escape}');
      dialogGone();
    });

    it('forgets what was typed and found when it is closed', async () => {
      const { user } = await opened({ [recordsAt(QUERY)]: hits([]) });
      await user.type(field(), QUERY);
      await user.click(modeButton(SearchMode.Records));
      await user.click(closeButton());
      await user.click(find());
      expect(field()).toHaveValue('');
      expect(modeButton(SearchMode.Books)).toHaveAttribute('aria-pressed', 'true');
    });

    it('a bug while downloading is reported and the dialog can be closed again', async () => {
      const bug = new Error('a bug');
      const reported = vi.spyOn(console, 'error').mockImplementation(() => {});

      const { user } = await opened({
        [DOWNLOAD]: () => {
          throw bug;
        },
      });

      await user.click(downloads()[0]!);
      await waitFor(() => expect(reported).toHaveBeenCalledWith(bug));
      await waitFor(() => expect(closeButton()).toBeEnabled());
      await user.keyboard('{Escape}');
      dialogGone();
    });

    it('cannot be closed while a book downloads', async () => {
      const answer = deferred<RawAnswer>();
      const { user } = await opened({ [DOWNLOAD]: () => answer.promise });
      await user.click(downloads()[0]!);
      expect(closeButton()).toBeDisabled();
      await user.keyboard('{Escape}');
      expect(dialog()).toBeInTheDocument();
      await act(async () => answer.resolve(refused(REFUSAL)));
    });
  });

  describe('the repository', () => {
    it('is not offered as a choice while there is only one', async () => {
      await opened();
      expect(inDialog('.browse__repository')).toHaveAttribute('hidden');
    });

    it('is a choice among them all, each named with its address, when there are several', async () => {
      await opened({ [LIST]: listing(HEDGEHOG, ARCHIVE) });
      const choice = inDialog('.browse__repository');

      expect(choice).not.toHaveAttribute('hidden');
      expect(choice).toHaveAccessibleName(t('browseRepository'));

      expect(allElements('option', choice).map((option) => option.textContent)).toEqual([
        t('repositoryLabelBuiltIn', { name: HEDGEHOG.name }),
        t('repositoryLabel', { name: ARCHIVE.name, address: ARCHIVE.address }),
      ]);
    });

    it('chosen, has its books searched', async () => {
      const { user } = await opened({
        [LIST]: listing(HEDGEHOG, ARCHIVE),
        [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
        [heldAt(['a1'], ARCHIVE.address)]: held(),
      });

      await user.selectOptions(inDialog('.browse__repository'), ARCHIVE.address);
      await listed('a1');
    });

    it('cannot be changed while a book downloads', async () => {
      const answer = deferred<RawAnswer>();

      const { user } = await opened({
        [LIST]: listing(HEDGEHOG, ARCHIVE), [DOWNLOAD]: () => answer.promise,
      });

      await user.click(downloads()[0]!);
      expect(inDialog('.browse__repository')).toBeDisabled();
      await act(async () => answer.resolve(refused(REFUSAL)));
    });

    it('says why the list could not be read and reads it again on Retry', async () => {
      let healthy = false;

      const { user } = await open({
        [LIST]: () => (healthy ? listing(HEDGEHOG) : refused(REFUSAL, 500)),
      });

      await waitFor(() => expect(statusText().textContent).toBe(REFUSAL_SENTENCE));
      healthy = true;
      await user.click(inDialog('.browse__retry'));
      await waitFor(() => expect(titles()).toContain(titleOf('b1')));
    });
  });

  describe('searching', () => {
    it('finds the books for what is typed, after a pause in typing', async () => {
      const { user } = await opened({ [booksAt(QUERY)]: books([book('b3')]), [heldAt(['b3'])]: held() });
      await user.type(field(), QUERY);
      await listed('b3');
    });

    it('while it searches, says so in words for who hears the page, and draws the shape of the results', async () => {
      const found = deferred<RawAnswer>();
      await open({ [booksAt()]: () => found.promise, [heldAt(['b1'])]: held() });
      await waitFor(() => expect(statusText().textContent).toBe(t('browseLoading')));
      expect(inDialog('.browse__status')).toHaveClass('browse__status--loading');
      expect(inDialog('.browse__skeleton')).toHaveClass('skeleton');
      expect(inDialog('.browse__results')).toHaveAttribute('aria-busy', 'true');
      await act(async () => found.resolve(books([book('b1')])));
      await listed('b1');
      expect(queryElement('.skeleton', dialog())).toBeNull();
      expect(inDialog('.browse__status')).not.toHaveClass('browse__status--loading');
      expect(inDialog('.browse__results')).toHaveAttribute('aria-busy', 'false');
    });

    it('draws the shape of the results while the repositories are read, too', async () => {
      const listedRepositories = deferred<RawAnswer>();
      await open({ [LIST]: () => listedRepositories.promise });
      expect(statusText().textContent).toBe(t('repositoriesLoading'));
      expect(inDialog('.browse__skeleton')).toHaveClass('skeleton');
      await act(async () => listedRepositories.resolve(listing(HEDGEHOG)));
      await listed('b1', 'b2');
      expect(queryElement('.skeleton', dialog())).toBeNull();
    });

    it('finds at once on Enter', async () => {
      vi.useFakeTimers();
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const { http } = show({ [booksAt(QUERY)]: books([book('b3')]), [heldAt(['b3'])]: held() });
      await user.click(find());
      await vi.advanceTimersByTimeAsync(0);
      await user.type(field(), `${QUERY}{Enter}`);
      await vi.advanceTimersByTimeAsync(0);
      const route = booksAt(QUERY);
      expect(http.calls.filter((call) => `${call.method} ${call.path}` === route)).toHaveLength(1);
      expect(titles()).toEqual([titleOf('b3')]);
    });

    it('says what the field is for in each mode, and takes at most 100 characters for records', async () => {
      const { user } = await opened({ [recordsAt('')]: hits([]) });
      expect(field()).toHaveAttribute('placeholder', t('browseSearch'));
      expect(field()).toHaveAttribute('maxlength', '200');
      await user.click(modeButton(SearchMode.Records));
      expect(field()).toHaveAttribute('placeholder', t('recordsSearch'));
      expect(field()).toHaveAccessibleName(t('recordsSearch'));
      expect(field()).toHaveAttribute('maxlength', '100');
      expect(field()).toHaveFocus();
    });

    it('shows each book with its summary, Download… and its tip, and offers Open on one already in a recent folder', async () => {
      await open({ [heldAt(['b1', 'b2'])]: held('b2') });
      await listed('b1', 'b2');
      const [first, second] = items();

      expect(allElements('.book-summary__line', first)[0]).toHaveTextContent(SUMMARY_LINE);
      expect(tipOf(getElement('.browse__download', first))).toBe(t('downloadTitle'));
      expect(getElement('.browse__download', first)).toHaveAccessibleName(t('download'));
      await waitFor(() => expect(getElement('.browse__open', second)).not.toHaveAttribute('hidden'));
      expect(getElement('.browse__open', first)).toHaveAttribute('hidden');
      expect(getElement('.browse__open', second)).toHaveAccessibleName(t('openHere'));
    });

    it('says what went wrong, as an error, with Retry when trying again may help', async () => {
      await open({ [booksAt()]: refused('the repository cannot be reached', 502) });
      await waitFor(() => expect(statusText().textContent).toBe(t('browseUnreachable')));
      expect(inDialog('.browse__status')).toHaveClass('browse__status--error');
      expect(inDialog('.browse__retry')).not.toHaveAttribute('hidden');
      expect(inDialog('.browse__retry')).toHaveAccessibleName(t('retry'));
    });

    it('says there is nothing found, not as an error and without Retry', async () => {
      await open({ [booksAt()]: books([]) });
      await waitFor(() => expect(statusText().textContent).toBe(t('browseNoBooks')));
      expect(inDialog('.browse__status')).not.toHaveClass('browse__status--error');
      expect(inDialog('.browse__retry')).toHaveAttribute('hidden');
    });

    it('shows the records of a name grouped under their book', async () => {
      const { user } = await opened({
        [recordsAt(QUERY)]: hits([hit('b1', 'r1'), hit('b1', 'r2')]), [heldAt(['b1'])]: held(),
      });

      await user.type(field(), QUERY);
      await user.click(modeButton(SearchMode.Records));
      const group = await findElement('.browse__group');
      expect(getElement('.browse__group-title', group).textContent).toBe(titleOf('b1'));
      expect(getElement('.browse__group-detail', group)).toHaveTextContent(RECORDS_DETAIL);
      expect(allElements('.browse__hit', group)).toHaveLength(2);
    });

    it('says when the hits stop at the most a search shows', async () => {
      const many = Array.from({ length: CAP }, (_, at) => hit('b1', `r${at}`));
      const { user } = await opened({ [recordsAt(QUERY)]: hits(many), [heldAt(['b1'])]: held() });
      await user.type(field(), QUERY);
      await user.click(modeButton(SearchMode.Records));

      await waitFor(() => expect(inDialog('.browse__capped').textContent)
        .toBe(t('recordsCapped', { count: CAP })));

      expect(inDialog('.browse__capped')).toBeVisible();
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
      expect(inDialog('.browse__more')).toHaveAccessibleName(t('browseMore'));
      await user.click(inDialog('.browse__more'));
      await listed('b1', 'b2');
      expect(inDialog('.browse__more')).toHaveAttribute('hidden');
    });

    it('say they are loading while they are', async () => {
      const page = deferred<RawAnswer>();
      const { user } = await opened({ ...paged, [booksAt('', 'c2')]: () => page.promise });
      await user.click(inDialog('.browse__more'));
      const more = inDialog('.browse__more');
      expect(more.textContent).toBe(t('browseMoreLoading'));
      expect(more).toBeDisabled();
      expect(getElement('.spinner', more)).toHaveAttribute('aria-hidden', 'true');
      expect(queryElement('.skeleton', dialog())).toBeNull();
      await act(async () => page.resolve(books([book('b2')])));
      await waitFor(() => expect(queryElement('.spinner', dialog())).toBeNull());
    });

    it('cannot be asked for while a book downloads', async () => {
      const answer = deferred<RawAnswer>();
      const { user } = await opened({ ...paged, [DOWNLOAD]: () => answer.promise });
      await user.click(downloads()[0]!);
      expect(inDialog('.browse__more')).toBeDisabled();
      await act(async () => answer.resolve(refused(REFUSAL)));
    });

    it('take the focus to the first book they brought when Load more goes', async () => {
      const { user } = await opened({ ...paged, [booksAt('', 'c2')]: books([book('b2')]) });
      await user.click(inDialog('.browse__more'));
      await listed('b1', 'b2');
      await waitFor(() => expect(getElement('.browse__download', items()[1])).toHaveFocus());
    });
  });

  describe('getting a book', () => {
    it('opens the review page once the book is downloaded', async () => {
      const { user } = await opened({ [DOWNLOAD]: ok(OPENED) });
      await user.click(downloads()[0]!);
      await waitFor(() => dialogGone());
      expect(getElement('.review')).toBeInTheDocument();
    });

    it('opens the review page for a book opened from its recent folder', async () => {
      const { user } = await open({ [heldAt(['b1', 'b2'])]: held('b1'), [OPEN]: ok(OPENED) });
      await waitFor(() => expect(getElement('.browse__open', items()[0])).not.toHaveAttribute('hidden'));
      await user.click(getElement('.browse__open', items()[0]));
      await waitFor(() => expect(getElement('.review')).toBeInTheDocument());
    });

    it('says the book is downloading, and every control waits', async () => {
      const answer = deferred<RawAnswer>();
      const { user } = await opened({ [DOWNLOAD]: () => answer.promise });
      await user.click(downloads()[0]!);
      const downloading = downloads()[0]!;
      expect(downloading.textContent).toBe(t('downloading'));
      expect(downloading).toBeDisabled();
      expect(getElement('.spinner', downloading)).toHaveAttribute('aria-hidden', 'true');
      expect(allElements('.spinner', dialog())).toHaveLength(1);
      expect(field()).toBeDisabled();
      expect(modeButton(SearchMode.Records)).toBeDisabled();
      await act(async () => answer.resolve(refused(REFUSAL)));
    });

    it('says under the book why its download failed', async () => {
      const { user } = await opened({ [DOWNLOAD]: refused(FOLDER_REFUSAL) });
      await user.click(downloads()[0]!);
      const failure = getElement('.browse__error', items()[0]);
      await waitFor(() => expect(failure.textContent).toBe(`${FOLDER_REFUSAL_SENTENCE} ${t('downloadHint')}`));
      expect(failure).toBeVisible();
    });

    it('says outside the desktop window that downloading needs the desktop app', async () => {
      const { user } = await opened({}, { desktop: false });
      expect(inDialog('.browse__desktop').textContent).toBe(t('downloadDesktop'));
      expect(inDialog('.browse__desktop')).not.toBeVisible();
      await user.click(downloads()[0]!);
      expect(inDialog('.browse__desktop')).toBeVisible();
    });
  });
});
