import { act, waitFor } from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { Screen } from '@app';
import { LOCAL_PLACE } from '@contexts/search/place-results';
import { RecordType } from '@domain/book';
import { FIRST_YEAR, LAST_YEAR, Match } from '@domain/search';
import { appState, reviewingAppState } from '../../../../support/app-state';
import deferred from '../../../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import fakeHttp, { ok, type Route } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import {
  ARCHIVE, DOWNLOAD, HEDGEHOG, LIST, LOCAL_ARCHIVES, LOCAL_FOLDER, LOCAL_OPEN, OPEN, archiveList,
  archivesAt, book, books, booksAt, filtersOf, held, heldAt, hit, hits, listing, localBook,
  localBooks, localBooksAt, localHit, localHits, localPlacesAt, localRecordsAt, placeList,
  placesAt, recordsAt, refused,
} from '../../../../support/search-results';
import tipOf from '../../../../support/tips';
import { t, tc } from '../../../../support/words';

const OPENED = reviewingAppState({ folder: '/books/b1', name: 'b1' });
const QUERY = 'Дунай';
const PLACE = 'Домоткань';
const RECORDS_DETAIL = 'Домоткань · 1946–1947';
const REFUSAL = 'Nope';
const REFUSAL_SENTENCE = 'Nope.';
const FOLDER_REFUSAL = 'this folder already holds a book';
const FOLDER_REFUSAL_SENTENCE = 'This folder already holds a book.';
const CAP = 200;
const BOOK_TEXT_MAX = 200;

interface Options {
  desktop?: boolean;
  pick?: () => Promise<string | null>;
}

const show = (routes: Record<string, Route> = {}, options: Options = {}) => {
  const http = fakeHttp({
    [LIST]: listing(HEDGEHOG),
    [booksAt()]: books([book('b1'), book('b2')]),
    [heldAt(['b1', 'b2'])]: held(),
    [localBooksAt()]: localBooks(),
    [booksAt(QUERY)]: books([]),
    [recordsAt(QUERY)]: hits([]),
    [localBooksAt(QUERY)]: localBooks(),
    [localRecordsAt(QUERY)]: localHits([]),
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
const chip = (name: string) => inDialog(`.browse__chip--${name} .chip__button`);
const chipText = (name: string) => inDialog(`.browse__chip--${name} .chip__text`).textContent;
const cross = (name: string) => inDialog(`.browse__chip--${name} .chip__clear`);
const matchControl = () => inDialog('.browse__match-control');
const popover = () => getElement('.popover');
const noPopover = () => expect(queryElement('.popover')).toBeNull();
const item = (selector: string) => getElement(`.popover ${selector}`);
const section = (place: string = HEDGEHOG.address) => inDialog(`.browse__place[data-place="${place}"]`);
const inSection = (place: string, selector: string) => getElement(selector, section(place));
const more = () => inSection(HEDGEHOG.address, '.browse__more');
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
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('opening and closing', () => {
    it('opens from Find on the home page, and is not there before, with the empty search field focused and every place chosen', async () => {
      const { user } = show();
      expect(queryElement('.dialog')).toBeNull();
      await user.click(find());
      expect(dialog()).toHaveAccessibleName(t('browseTitle'));
      expect(field()).toHaveFocus();
      expect(field()).toHaveAccessibleName(t('browseSearch'));
      expect(field()).toHaveValue('');
      expect(field()).toHaveAttribute('maxlength', String(BOOK_TEXT_MAX));
      expect(closeButton()).toHaveAccessibleName(t('close'));
      expect(matchControl()).toHaveAccessibleName(t('searchMatch', { match: Match.Typos }));
      expect(chip('where')).toHaveAccessibleName(t('searchAllPlaces'));
      expect(chip('type')).toHaveAccessibleName(t('searchAnyType'));
      expect(chip('years')).toHaveAccessibleName(t('searchAnyYear'));
      expect(chip('place')).toHaveAccessibleName(t('searchAnyPlace'));
      expect(chip('archive')).toHaveAccessibleName(t('searchAnyArchive'));
      expect(queryElement('.browse__clear-filters')).toBeNull();
    });

    it('closes with its button, and the focus goes back to Find', async () => {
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

    it('forgets what was typed, the match and the filters when it is closed', async () => {
      const { user } = await opened();
      await user.type(field(), QUERY);
      await user.click(chip('type'));
      await user.click(item('.browse__type-birth'));
      await user.click(matchControl());
      await user.click(item('.browse__match-50'));
      await user.click(closeButton());
      await user.click(find());
      expect(field()).toHaveValue('');
      expect(chipText('type')).toBe(t('searchAnyType'));
      expect(matchControl().textContent).toBe(t('searchMatch', { match: Match.Typos }));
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

  describe('the places', () => {
    const TWO = {
      [LIST]: listing(HEDGEHOG, ARCHIVE),
      [booksAt('', null, ARCHIVE.address)]: books([book('a1')]),
      [heldAt(['a1'], ARCHIVE.address)]: held(),
      [localBooksAt()]: localBooks(localBook('own')),
    };

    it('are offered under All places: every place, then this computer and each repository by its name', async () => {
      const { user } = await opened(TWO);
      await waitFor(() => expect(allElements('.browse__place')).toHaveLength(3));
      await user.click(chip('where'));
      expect(popover()).toHaveAttribute('role', 'menu');
      expect(popover()).toHaveAccessibleName(t('searchPlacesTitle'));
      expect(item('.browse__where-all')).toHaveAccessibleName(t('searchAllPlaces'));

      expect(allElements('.popover [role="menuitemcheckbox"]').map((one) => one.getAttribute('aria-label')))
        .toEqual([t('searchAllPlaces'), t('searchLocal'), HEDGEHOG.name, ARCHIVE.name]);

      expect(allElements('.popover [aria-checked="true"]')).toHaveLength(4);
    });

    it('with every place chosen, what was found is grouped by place, each under its name', async () => {
      await opened(TWO);
      await waitFor(() => expect(allElements('.browse__place')).toHaveLength(3));

      expect(allElements('.browse__place').map((each) => each.dataset.place))
        .toEqual([LOCAL_PLACE, HEDGEHOG.address, ARCHIVE.address]);

      expect(inSection(ARCHIVE.address, '.browse__place-name').textContent).toBe(ARCHIVE.name);
      await waitFor(() => expect(inSection(ARCHIVE.address, '.book-summary__title').textContent).toBe(titleOf('a1')));
      expect(inSection(LOCAL_PLACE, '.book-summary__title').textContent).toBe(localBook('own').title);
    });

    it('a place unticked is not shown, the chip names those left, and its cross brings every place back', async () => {
      const { user } = await opened(TWO);
      await waitFor(() => expect(allElements('.browse__place')).toHaveLength(3));
      await user.click(chip('where'));
      await user.click(allElements('.popover .browse__where-place')[1]!);
      expect(allElements('.browse__place').map((each) => each.dataset.place)).toEqual([LOCAL_PLACE, ARCHIVE.address]);
      expect(chipText('where')).toBe(`${t('searchLocal')}, ${ARCHIVE.name}`);
      expect(inDialog('.browse__chip--where')).toHaveClass('chip--set');
      await user.keyboard('{Escape}');
      const clear = cross('where');
      expect(clear).toHaveAccessibleName(t('searchClearChip', { value: `${t('searchLocal')}, ${ARCHIVE.name}` }));
      await user.click(clear);
      expect(allElements('.browse__place')).toHaveLength(3);
      expect(chipText('where')).toBe(t('searchAllPlaces'));
    });

    it('cannot be changed while a book downloads', async () => {
      const answer = deferred<RawAnswer>();
      const { user } = await opened({ [DOWNLOAD]: () => answer.promise });
      await user.click(downloads()[0]!);
      expect(chip('where')).toBeDisabled();
      expect(matchControl()).toBeDisabled();
      await act(async () => answer.resolve(refused(REFUSAL)));
    });

    it('says why the repositories could not be read and reads them again on Retry', async () => {
      let healthy = false;

      const { user } = await open({
        [LIST]: () => (healthy ? listing(HEDGEHOG) : refused(REFUSAL, 500)),
      });

      await waitFor(() => expect(statusText().textContent).toBe(REFUSAL_SENTENCE));
      expect(inDialog('.browse__status')).toHaveClass('browse__status--error');
      healthy = true;
      await user.click(inDialog('.browse__retry'));
      await waitFor(() => expect(titles()).toContain(titleOf('b1')));
      expect(inDialog('.browse__status')).not.toBeVisible();
    });
  });

  describe('searching', () => {
    it('finds the books for what is typed, after a pause in typing', async () => {
      const { user } = await opened({ [booksAt(QUERY)]: books([book('b3')]), [heldAt(['b3'])]: held() });
      await user.type(field(), QUERY);
      await listed('b3');
    });

    it('while a place is searched, says so in words for who hears the page, and draws the shape of its results', async () => {
      const found = deferred<RawAnswer>();
      await open({ [booksAt()]: () => found.promise, [heldAt(['b1'])]: held() });
      const waiting = await findElement('.browse__place[data-place] .browse__skeleton');
      expect(waiting).toHaveClass('skeleton');
      await waitFor(() => expect(getElement('.skeleton__label', waiting).textContent).toBe(t('browseLoading')));
      expect(section()).toHaveAttribute('aria-busy', 'true');
      expect(inDialog('.browse__results')).toHaveAttribute('aria-busy', 'true');
      await act(async () => found.resolve(books([book('b1')])));
      await listed('b1');
      expect(queryElement('.skeleton', dialog())).toBeNull();
      expect(inDialog('.browse__results')).toHaveAttribute('aria-busy', 'false');
    });

    it('says that the repositories are being read, for who hears the page, while they are', async () => {
      const listedRepositories = deferred<RawAnswer>();
      await open({ [LIST]: () => listedRepositories.promise });
      expect(statusText().textContent).toBe(t('repositoriesLoading'));
      expect(inDialog('.browse__status')).toHaveClass('browse__status--loading');
      await act(async () => listedRepositories.resolve(listing(HEDGEHOG)));
      await listed('b1', 'b2');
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

    it('shows each book with its summary, Download and its tip, and offers Open on one already in a recent folder', async () => {
      await open({ [heldAt(['b1', 'b2'])]: held('b2') });
      await listed('b1', 'b2');
      const [first, second] = items();
      expect(getElement('.browse__fact-place', first).textContent).toBe(PLACE);
      expect(getElement('.browse__fact-years', first).textContent).toBe('1946');
      expect(tipOf(getElement('.browse__download', first))).toBe(t('downloadTitle'));
      await waitFor(() => expect(getElement('.browse__open', second)).not.toHaveAttribute('hidden'));
      expect(getElement('.browse__open', first)).toHaveAttribute('hidden');
    });

    it('counts what a place holds of each kind, with a plus while there is more to load', async () => {
      await opened({ [booksAt()]: books([book('b1'), book('b2')], 'c2') });
      expect(inSection(HEDGEHOG.address, '.browse__kind--books .browse__kind-count').textContent).toBe('2+');
    });

    it('says on a place what went wrong there, with Retry when trying again may help', async () => {
      let healthy = false;

      const { user } = await open({
        [booksAt()]: () => (healthy ? books([book('b1')]) : refused('the repository cannot be reached', 502)),
        [heldAt(['b1'])]: held(),
      });

      await waitFor(() => expect(inSection(HEDGEHOG.address, '.browse__failure-text').textContent)
        .toBe(t('browseUnreachable')));

      healthy = true;
      await user.click(inSection(HEDGEHOG.address, '.browse__place-retry'));
      await listed('b1');
      expect(queryElement('.browse__place-failure')).toBeNull();
    });

    it('says on a place that it holds nothing, not as an error and without Retry', async () => {
      await open({ [booksAt()]: books([]) });

      await waitFor(() => expect(inSection(HEDGEHOG.address, '.browse__none').textContent)
        .toBe(t('browseNoBooks')));

      expect(queryElement('.browse__place-failure')).toBeNull();
    });

    it('shows the records of a name grouped under their book, after the books of the place', async () => {
      const { user } = await opened({
        [booksAt(QUERY)]: books([book('b3')]),
        [recordsAt(QUERY)]: hits([hit('b1', 'r1'), hit('b1', 'r2')]),
        [heldAt(['b3', 'b1'])]: held(),
      });

      await user.type(field(), QUERY);
      const group = await findElement('.browse__group');
      expect(getElement('.browse__group-title', group).textContent).toBe(titleOf('b1'));
      expect(getElement('.browse__group-detail', group)).toHaveTextContent(RECORDS_DETAIL);
      expect(allElements('.browse__hit', group)).toHaveLength(2);

      expect(allElements('.browse__kind', section()).map((kind) => kind.className))
        .toEqual(['browse__kind browse__kind--books', 'browse__kind browse__kind--records']);
    });

    it('says when a place’s hits stop at the most a search shows', async () => {
      const many = Array.from({ length: CAP }, (_, at) => hit('b1', `r${at}`));
      const { user } = await opened({ [recordsAt(QUERY)]: hits(many), [heldAt(['b1'])]: held() });
      await user.type(field(), QUERY);

      await waitFor(() => expect(inSection(HEDGEHOG.address, '.browse__capped').textContent)
        .toBe(t('recordsCapped', { count: CAP })));

      expect(inSection(HEDGEHOG.address, '.browse__capped')).toBeVisible();
    });
  });

  describe('the books of this computer', () => {
    const OWN = {
      [localBooksAt(QUERY)]: localBooks(localBook('own')),
      [localRecordsAt(QUERY)]: localHits([localHit('own', 'r1')]),
    };

    it('are found with the repositories’, each to open and none to download', async () => {
      const { user } = await opened(OWN);
      await user.type(field(), QUERY);
      const own = await findElement(`.browse__place[data-place="${LOCAL_PLACE}"] .browse__item`);
      expect(getElement('.book-summary__title', own).textContent).toBe(localBook('own').title);
      expect(getElement('.browse__open', own)).toBeVisible();
      expect(queryElement('.browse__download', own)).toBeNull();
      expect(own).toHaveTextContent(LOCAL_FOLDER);
      expect(inSection(LOCAL_PLACE, '.browse__hit')).toBeInTheDocument();
    });

    it('Open shows the book on the review page', async () => {
      const { user, http } = await opened({ ...OWN, [LOCAL_OPEN]: ok(OPENED) });
      await user.type(field(), QUERY);
      const own = await findElement(`.browse__place[data-place="${LOCAL_PLACE}"] .browse__item`);
      await user.click(getElement('.browse__open', own));
      await waitFor(() => expect(getElement('.review')).toBeInTheDocument());

      expect(http.calls.find((call) => call.path === '/api/local/open')?.body)
        .toEqual({ folder: LOCAL_FOLDER, name: 'own' });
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
      await user.click(more());
      await listed('b1', 'b2');
      expect(queryElement('.browse__more')).toBeNull();
    });

    it('say they are loading while they are', async () => {
      const page = deferred<RawAnswer>();
      const { user } = await opened({ ...paged, [booksAt('', 'c2')]: () => page.promise });
      await user.click(more());
      expect(more().textContent).toBe(t('browseMoreLoading'));
      expect(more()).toBeDisabled();
      expect(getElement('.spinner', more())).toHaveAttribute('aria-hidden', 'true');
      expect(queryElement('.skeleton', dialog())).toBeNull();
      await act(async () => page.resolve(books([book('b2')])));
      await waitFor(() => expect(queryElement('.spinner', dialog())).toBeNull());
    });

    it('cannot be asked for while a book downloads', async () => {
      const answer = deferred<RawAnswer>();
      const { user } = await opened({ ...paged, [DOWNLOAD]: () => answer.promise });
      await user.click(downloads()[0]!);
      expect(more()).toBeDisabled();
      await act(async () => answer.resolve(refused(REFUSAL)));
    });

    it('take the focus to the first book they brought when Load more goes', async () => {
      const { user } = await opened({ ...paged, [booksAt('', 'c2')]: books([book('b2')]) });
      await user.click(more());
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

    it('says why a book could not be opened from its recent folder', async () => {
      const { user } = await open({ [heldAt(['b1', 'b2'])]: held('b1'), [OPEN]: refused(REFUSAL, 409) });
      await waitFor(() => expect(getElement('.browse__open', items()[0])).not.toHaveAttribute('hidden'));
      await user.click(getElement('.browse__open', items()[0]));
      await waitFor(() => expect(statusText().textContent).toBe(REFUSAL_SENTENCE));
      expect(inDialog('.browse__status')).toBeVisible();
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

  describe('the match', () => {
    const LOOSER = filtersOf({ match: Match.Similar });

    it('opens its menu of five under it, the match asked chosen and in focus', async () => {
      const { user } = await opened();
      await user.click(matchControl());
      expect(matchControl()).toHaveAttribute('aria-expanded', 'true');
      expect(matchControl()).toHaveAttribute('aria-haspopup', 'menu');
      expect(popover()).toHaveAccessibleName(t('searchMatchTitle'));

      expect(allElements('.popover [role="menuitemradio"]').map((one) => one.getAttribute('aria-label')))
        .toEqual([100, 90, 75, 50, 30].map((match) => t('searchMatch', { match })));

      expect(item('.browse__match-90')).toHaveAttribute('aria-checked', 'true');
      expect(item('.browse__match-90')).toHaveFocus();
      expect(getElement('.popover__item-note', item('.browse__match-100')).textContent).toBe(t('searchMatchExact'));
    });

    it('chosen, asks again at once, closes its menu and gives the focus back to the control', async () => {
      const { user, http } = await opened({ [booksAt('', null, HEDGEHOG.address, LOOSER)]: books([book('b9')]), [heldAt(['b9'])]: held() });
      await user.click(matchControl());
      await user.click(item('.browse__match-75'));
      noPopover();
      expect(matchControl()).toHaveFocus();
      expect(matchControl().textContent).toBe(t('searchMatch', { match: Match.Similar }));
      await listed('b9');
      expect(http.calls.filter((call) => `GET ${call.path}` === booksAt('', null, HEDGEHOG.address, LOOSER))).toHaveLength(1);
    });
  });

  describe('the popovers', () => {
    it('Escape closes the one open and gives the focus back to its chip, and a second Escape closes the dialog', async () => {
      const { user } = await opened();
      await user.click(chip('type'));
      expect(chip('type')).toHaveAttribute('aria-expanded', 'true');
      await user.keyboard('{Escape}');
      noPopover();
      expect(dialog()).toBeInTheDocument();
      expect(chip('type')).toHaveFocus();
      expect(chip('type')).toHaveAttribute('aria-expanded', 'false');
      await user.keyboard('{Escape}');
      dialogGone();
    });

    it('a click outside closes the one open, the dialog stays and the focus goes back to its chip', async () => {
      const { user } = await opened();
      await user.click(chip('years'));
      await user.click(inDialog('.browse__results'));
      noPopover();
      expect(dialog()).toBeInTheDocument();
      expect(chip('years')).toHaveFocus();
    });

    it('one is open at a time, and its chip pressed again closes it', async () => {
      const { user } = await opened();
      await user.click(chip('type'));
      await user.click(chip('where'));
      expect(allElements('.popover')).toHaveLength(1);
      expect(popover()).toHaveAccessibleName(t('searchPlacesTitle'));
      await user.click(chip('where'));
      noPopover();
    });

    it('Tab and Shift+Tab go round the controls of the one open, and never leave it', async () => {
      const { user } = await opened();
      await user.click(chip('years'));
      const presets = allElements('.popover .popover__preset');
      expect(item('.browse__year-from')).toHaveFocus();
      await user.tab();
      expect(item('.browse__year-to')).toHaveFocus();
      await user.tab();
      await user.tab();
      await user.tab();
      expect(presets[presets.length - 1]).toHaveFocus();
      await user.tab();
      expect(item('.browse__year-from')).toHaveFocus();
      await user.tab({ shift: true });
      expect(presets[presets.length - 1]).toHaveFocus();
    });

    it('the arrows bring the item they reach into sight, in a list that scrolls', async () => {
      const { user } = await opened({
        [archivesAt()]: archiveList(['ДАКО', 6], ['ЦДІАК', 2]), [LOCAL_ARCHIVES]: archiveList(),
      });

      await user.click(chip('archive'));
      await waitFor(() => expect(allElements('.popover .browse__archive-choice')).toHaveLength(2));
      expect(getElement('.popover .browse__archive-choice:last-child').closest('.popover__list')).not.toBeNull();
      item('.browse__archive-any').focus();
      await user.keyboard('{End}');
      const last = getElement('.popover .browse__archive-choice:last-child');
      expect(last).toHaveFocus();
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts.at(-1)).toBe(last);
      expect(Element.prototype.scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' });
    });

    it('stays under its control when the window is resized, and when its own size changes', async () => {
      let resized: ResizeObserverCallback = () => {};

      const Observer = function Observer(callback: ResizeObserverCallback): ResizeObserver {
        resized = callback;

        return { observe() {}, unobserve() {}, disconnect() {} };
      };

      vi.stubGlobal('ResizeObserver', Observer);
      const { user } = await opened();

      const rect = (right: number) => ({
        left: 0, top: 0, right, bottom: 40, width: right, height: 40,
      } as DOMRect);

      vi.spyOn(document.body, 'getBoundingClientRect').mockReturnValue(rect(1000));
      const anchor = vi.spyOn(matchControl(), 'getBoundingClientRect').mockReturnValue(rect(600));
      await user.click(matchControl());
      expect(popover().style.left).toBe('600px');
      anchor.mockReturnValue(rect(500));

      act(() => {
        window.dispatchEvent(new Event('resize'));
      });

      expect(popover().style.left).toBe('500px');
      anchor.mockReturnValue(rect(450));
      act(() => resized([], {} as ResizeObserver));
      expect(popover().style.left).toBe('450px');
    });

    it('the arrows go from item to item, round, and Enter or Space choose the one in focus', async () => {
      const { user } = await opened();
      await user.click(chip('type'));
      expect(item('.browse__type-birth')).toHaveFocus();
      await user.keyboard('{ArrowUp}');
      expect(item('.browse__type-other')).toHaveFocus();
      await user.keyboard('{ArrowDown}{ArrowDown}');
      expect(item('.browse__type-marriage')).toHaveFocus();
      await user.keyboard('{Enter}');
      expect(item('.browse__type-marriage')).toHaveAttribute('aria-checked', 'true');
      await user.keyboard('{End} ');
      expect(item('.browse__type-other')).toHaveAttribute('aria-checked', 'true');
      expect(chipText('type')).toBe(`${t('searchTypeMarriages')}, ${t('searchTypeOther')}`);
    });
  });

  describe('the filters', () => {
    const BIRTHS = filtersOf({ types: [RecordType.Birth] });
    const SETTLEMENT = 'Домоткань';
    const DISTRICT = 'Верхньодніпровський повіт';
    const WHOLE = `${SETTLEMENT}, ${DISTRICT}`;
    const TYPED = 'Дом';
    const HATNE = 'Гатне';

    it('a type chosen asks for its records alone: the chip says it, and no book is shown', async () => {
      const { user, http } = await opened({
        [recordsAt(QUERY, null, HEDGEHOG.address, BIRTHS)]: hits([hit('b1', 'r1')]),
        [localRecordsAt(QUERY, BIRTHS)]: localHits([]),
        [heldAt(['b1'])]: held(),
      });

      await user.click(chip('type'));
      expect(item('.browse__type-birth')).toHaveAccessibleName(t('searchTypeBirths'));
      await user.click(item('.browse__type-birth'));
      await user.keyboard('{Escape}');
      await waitFor(() => expect(inDialog('.browse__prompt').textContent).toBe(t('recordsPrompt')));
      expect(items()).toHaveLength(0);
      await user.type(field(), QUERY);
      await findElement('.browse__hit');
      expect(queryElement('.browse__kind--books')).toBeNull();
      expect(inDialog('.browse__chip--type')).toHaveClass('chip--set');
      expect(chipText('type')).toBe(t('searchTypeBirths'));
      expect(http.calls.some((call) => call.path.startsWith('/api/repositories/books?') && call.path.includes('type='))).toBe(false);
    });

    it('the years typed are asked once the keys rest; a century is asked at once and shows as chosen', async () => {
      const from = filtersOf({ yearFrom: 1840 });
      const century = filtersOf({ yearFrom: 1800, yearTo: 1899 });

      const { user, http } = await opened({
        [booksAt('', null, HEDGEHOG.address, from)]: books([book('b4')]),
        [booksAt('', null, HEDGEHOG.address, century)]: books([book('b5')]),
        [heldAt(['b4'])]: held(),
        [heldAt(['b5'])]: held(),
      });

      await user.click(chip('years'));
      expect(chip('years')).toHaveAttribute('aria-haspopup', 'dialog');
      expect(item('.browse__year-from')).toHaveFocus();
      expect(item('.browse__year-from')).toHaveAccessibleName(t('searchYearFrom'));
      expect(item('.browse__year-to')).toHaveAccessibleName(t('searchYearTo'));
      await user.type(item('.browse__year-from'), '1840');
      await listed('b4');
      expect(chipText('years')).toBe(t('searchYearsFrom', { year: 1840 }));
      const [, nineteenth] = allElements('.popover .popover__preset');
      expect(nineteenth).toHaveAccessibleName(t('searchCentury19'));
      await user.click(nineteenth!);
      expect(nineteenth).toHaveAttribute('aria-pressed', 'true');
      await listed('b5');
      expect(chipText('years')).toBe('1800–1899');
      expect(http.calls.filter((call) => `GET ${call.path}` === booksAt('', null, HEDGEHOG.address, century))).toHaveLength(1);
    });

    it('a year that is no whole number from 1 to 9999 is marked wrong, said under the fields, and not asked', async () => {
      const { user, http } = await opened();
      await user.click(chip('years'));
      await user.type(item('.browse__year-from'), '18x');
      const problem = t('searchYearNotYear', { first: FIRST_YEAR, last: LAST_YEAR });
      expect(item('.browse__years-problem').textContent).toBe(problem);
      expect(item('.browse__year-from')).toHaveAttribute('aria-invalid', 'true');
      expect(item('.browse__year-from')).toHaveAccessibleDescription(problem);
      expect(item('.browse__year-to')).not.toHaveAttribute('aria-invalid');
      expect(chipText('years')).toBe(t('searchAnyYear'));
      await user.clear(item('.browse__year-from'));
      expect(queryElement('.browse__years-problem')).toBeNull();
      expect(item('.browse__year-from')).not.toHaveAttribute('aria-invalid');
      expect(http.calls.some((call) => call.path.includes('yearFrom=18x'))).toBe(false);
    });

    it('From after To is said under the fields, both marked wrong, and no years are asked until it is put right', async () => {
      const from = filtersOf({ yearFrom: 1900 });
      const range = filtersOf({ yearFrom: 1900, yearTo: 1950 });

      const { user, http } = await opened({
        [booksAt('', null, HEDGEHOG.address, from)]: books([book('b5')]),
        [booksAt('', null, HEDGEHOG.address, range)]: books([book('b6')]),
        [heldAt(['b5'])]: held(),
        [heldAt(['b6'])]: held(),
      });

      await user.click(chip('years'));
      await user.type(item('.browse__year-from'), '1900');
      await listed('b5');
      await user.type(item('.browse__year-to'), '1800');
      expect(item('.browse__years-problem').textContent).toBe(t('searchYearsReversed'));
      expect(item('.browse__year-from')).toHaveAttribute('aria-invalid', 'true');
      expect(item('.browse__year-to')).toHaveAttribute('aria-invalid', 'true');
      expect(chipText('years')).toBe(t('searchAnyYear'));
      await listed('b1', 'b2');
      await user.clear(item('.browse__year-to'));
      await user.type(item('.browse__year-to'), '1950');
      expect(queryElement('.browse__years-problem')).toBeNull();
      expect(item('.browse__year-to')).not.toHaveAttribute('aria-invalid');
      await listed('b6');
      expect(http.calls.some((call) => call.path.includes('yearFrom=1900&yearTo=1800'))).toBe(false);
    });

    it('the places offered are of every place searched, the settlement first; one chosen narrows to that whole place', async () => {
      const chosen = filtersOf({ place: WHOLE });

      const { user } = await opened({
        [placesAt()]: placeList([HATNE, 1]),
        [localPlacesAt()]: placeList(),
        [placesAt(TYPED)]: placeList([WHOLE, 3]),
        [localPlacesAt(TYPED)]: placeList([WHOLE, 1]),
        [booksAt('', null, HEDGEHOG.address, chosen)]: books([book('b6')]),
        [localBooksAt('', chosen)]: localBooks(),
        [heldAt(['b6'])]: held(),
      });

      await user.click(chip('place'));
      expect(item('.browse__place-field')).toHaveFocus();
      expect(item('.browse__place-field')).toHaveAccessibleName(t('searchPlaceField'));
      await waitFor(() => expect(item('.browse__place-choice')).toHaveAccessibleName(HATNE));
      await user.type(item('.browse__place-field'), TYPED);
      await waitFor(() => expect(item('.browse__place-choice')).toHaveAccessibleName(WHOLE));
      const choice = item('.browse__place-choice');
      expect(getElement('.popover__item-name', choice).textContent).toBe(SETTLEMENT);
      expect(getElement('mark.browse__match', choice).textContent).toBe(TYPED);
      expect(getElement('.popover__item-note', choice).textContent).toBe(DISTRICT);
      expect(getElement('.popover__item-count', choice).textContent).toBe('4');
      await user.click(choice);
      noPopover();
      expect(chipText('place')).toBe(SETTLEMENT);
      await listed('b6');
    });

    it('an archive chosen and a part of the reference typed are asked, and the chip says both', async () => {
      const archive = filtersOf({ archive: 'ДАКО' });
      const both = filtersOf({ archive: 'ДАКО', reference: '127' });

      const { user } = await opened({
        [archivesAt()]: archiveList(['ДАКО', 6]),
        [LOCAL_ARCHIVES]: archiveList(['ДАКО', 1], ['ЦДІАК', 2]),
        [booksAt('', null, HEDGEHOG.address, archive)]: books([book('b7')]),
        [booksAt('', null, HEDGEHOG.address, both)]: books([book('b8')]),
        [heldAt(['b7'])]: held(),
        [heldAt(['b8'])]: held(),
      });

      await user.click(chip('archive'));
      expect(item('.browse__archive-any')).toHaveAccessibleName(t('searchAnyArchive'));
      expect(item('.browse__archive-any')).toHaveAttribute('aria-checked', 'true');
      await waitFor(() => expect(allElements('.popover .browse__archive-choice').map((one) => one.getAttribute('aria-label'))).toEqual(['ДАКО', 'ЦДІАК']));
      await user.click(item('.browse__archive-choice[aria-label="ДАКО"]'));
      await listed('b7');
      expect(item('.browse__reference-field')).toHaveAccessibleName(t('searchReferenceHas'));
      await user.type(item('.browse__reference-field'), '127');
      await listed('b8');
      expect(chipText('archive')).toBe('ДАКО · 127');
    });

    it('Clear filters, there once one is set, clears every filter and keeps the match', async () => {
      const { user } = await opened();
      await user.click(chip('type'));
      await user.click(item('.browse__type-death'));
      await user.keyboard('{Escape}');
      const clear = inDialog('.browse__clear-filters');
      expect(clear).toHaveAccessibleName(t('searchClearFilters'));
      await user.click(clear);
      expect(chipText('type')).toBe(t('searchAnyType'));
      expect(queryElement('.browse__clear-filters')).toBeNull();
      await listed('b1', 'b2');
    });
  });

  describe('what was found', () => {
    const LUBLIN = { name: 'AP Lublin', fonds: '88/689/0/-/19' };
    const ASKED = '88/689';

    it('a book shows its archive file as a pill, the part of it that was asked marked', async () => {
      const { user } = await opened({
        [booksAt(ASKED)]: books([{ ...book('b3'), archive: LUBLIN }]),
        [localBooksAt(ASKED)]: localBooks(),
        [heldAt(['b3'])]: held(),
      });

      await user.type(field(), ASKED);
      await listed('b3');
      const pill = getElement('.browse__reference', items()[0]);
      expect(getElement('.browse__reference-archive', pill).textContent).toBe(LUBLIN.name);
      expect(getElement('.browse__reference-code', pill).textContent).toBe(LUBLIN.fonds);
      expect(getElement('mark.browse__match', pill).textContent).toBe(ASKED);
    });

    it('the records of a book are under its title, with the same pill', async () => {
      const { user } = await opened({
        [recordsAt(QUERY)]: hits([{ ...hit('b1', 'r1'), book: { ...hit('b1', 'r1').book, archive: { name: 'ДАКО', fonds: '127', file: '9' } } }]),
        [heldAt(['b1'])]: held(),
      });

      await user.type(field(), QUERY);
      const group = await findElement('.browse__group');
      expect(getElement('.browse__reference-code', group).textContent).toBe('127-9');
    });

    it('a word found as typed is marked, and one that only comes close at the match is underlined', async () => {
      const { user } = await opened({ [recordsAt('Дунуй')]: hits([hit('b1', 'r1')]), [heldAt(['b1'])]: held() });
      await user.type(field(), 'Дунуй');
      const close = await findElement('.browse__hit mark.browse__match');
      expect(close).toHaveClass('browse__match--close');
      expect(getElement('.browse__close-sign')).toBeInTheDocument();
    });

    it('is counted over the places, with a plus where there is more to load', async () => {
      await opened({ [booksAt()]: books([book('b1'), book('b2')], 'c2') });

      await waitFor(() => expect(inDialog('.browse__summary').textContent).toBe(tc(1, 'searchSummaryPlaces', {
        found: tc(2, 'searchSummaryBooks', { count: '2+' }), count: 1,
      })));
    });
  });

  describe('nothing found', () => {
    it('is said once at the match asked, with a looser match to try, which asks again', async () => {
      const looser = filtersOf({ match: Match.Similar });

      const { user } = await opened({
        [booksAt(QUERY, null, HEDGEHOG.address, looser)]: books([book('b3')]),
        [recordsAt(QUERY, null, HEDGEHOG.address, looser)]: hits([]),
        [localBooksAt(QUERY, looser)]: localBooks(),
        [localRecordsAt(QUERY, looser)]: localHits([]),
        [heldAt(['b3'])]: held(),
      });

      await user.type(field(), QUERY);
      await findElement('.browse__nothing');
      expect(inDialog('.browse__nothing-title').textContent).toBe(t('searchNothingTitle', { match: 90 }));
      expect(inDialog('.browse__nothing-text').textContent).toBe(t('searchNothingQuery', { query: QUERY }));
      expect(queryElement('.browse__place')).toBeNull();
      expect(queryElement('.browse__nothing-clear')).toBeNull();
      const looserButton = inDialog('.browse__looser');
      expect(looserButton).toHaveAccessibleName(t('searchTryMatch', { match: 75 }));
      await user.click(looserButton);
      await listed('b3');
      expect(queryElement('.browse__nothing')).toBeNull();
    });

    it('with filters set says so and offers to clear them; at 30 there is no looser match to try', async () => {
      const longShot = filtersOf({ match: Match.LongShot, types: [RecordType.Death] });

      const { user } = await opened({
        [recordsAt(QUERY, null, HEDGEHOG.address, longShot)]: hits([]),
        [localRecordsAt(QUERY, longShot)]: localHits([]),
      });

      await user.click(matchControl());
      await user.click(item('.browse__match-30'));
      await user.click(chip('type'));
      await user.click(item('.browse__type-death'));
      await user.keyboard('{Escape}');
      await user.type(field(), QUERY);
      await findElement('.browse__nothing');
      expect(inDialog('.browse__nothing-text').textContent).toBe(t('searchNothingChosen', { query: QUERY }));
      expect(queryElement('.browse__looser')).toBeNull();
      await user.click(inDialog('.browse__nothing-clear'));
      expect(chipText('type')).toBe(t('searchAnyType'));
    });
  });
});
