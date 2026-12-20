import { fireEvent, waitFor } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import { ChangeState } from '@domain/sync';
import ReviewPage from '@pages/review';
import { reviewingAppState } from '../../support/app-state';
import { details } from '../../support/book-details';
import { COMMITS, commitsPage } from '../../support/commit-routes';
import { entry, payload } from '../../support/books';
import { findElement, getElement, queryElement } from '../../support/elements';
import fakeHttp, { ok } from '../../support/fake-http';
import { DUPLICATES, FIRST, NONE_THERE } from '../../support/mount-publish';
import { registers } from '../../support/registers';
import renderApp from '../../support/render-app';
import tipOf from '../../support/tips';
import { t, tc } from '../../support/words';
import { TWO_EDITS, edited, withChanges } from '../../support/commit-views';
import { LOCAL, linked } from '../../support/sync-views';

const REJECTED_R2 = withChanges([edited('r1'), edited('r2', { state: ChangeState.Rejected })]);

const switcher = () => getElement('.book-switcher__button');
const OPEN_TITLE = 'Births 1946';

// WHY: a bar button the view has not shown yet is in the page, hidden.
const shown = (selector: string) => waitFor(() => {
  const found = getElement(selector);
  expect(found).toBeVisible();

  return found;
});

const openedBook = () => waitFor(() => (
  expect(getElement('.book-switcher__title').textContent).toBe(OPEN_TITLE)
));

const openPart = () => fireEvent.click(getElement('.part[data-part="p1"] .part__head'));

const typedInto = () => {
  const value = getElement('.value[data-record="0"][data-key="fields.name"]');
  value.focus();
  value.replaceChildren('Ivan');
};

const noDialog = () => waitFor(() => expect(queryElement('.dialog')).toBeNull());

describe('<ReviewPage>', () => {
  it('a folder with no usable book says so', async () => {
    const http = fakeHttp({ 'GET /api/books': ok([entry('a', { error: true })]) });
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    expect((await findElement('.transcript__empty')).textContent).toBe(t('noBooks'));
  });

  it('a folder with a usable book does not say there is none', async () => {
    const http = fakeHttp({ 'GET /api/books': ok([entry('a')]), 'GET /api/books/a': ok(payload()) });
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await openedBook();
    expect(queryElement('.transcript__empty')).toBeNull();
  });

  it('a value left with a refused save asks before another book is chosen in the list', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a'), entry('b')]),
      'GET /api/books/a': ok(payload(registers())),
      'PUT /api/books/a': { status: 403, payload: { error: 'Read-only.' } },
    });

    Element.prototype.scrollIntoView = vi.fn();
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await openedBook();
    openPart();
    typedInto();
    fireEvent.click(switcher());
    fireEvent.click(getElement('.book-switcher__item:not(.popover__item--on)'));
    const dialog = await findElement('.dialog--leave');
    expect(getElement('.dialog__title', dialog).textContent).toBe(t('leaveTitle'));
    fireEvent.click(getElement('.leave__back', dialog));
    await noDialog();
    expect(getElement('.book-switcher__title').textContent).toBe(OPEN_TITLE);
  });

  it('Publish on a local book checks its details first, then asks where to publish it', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]),
      'GET /api/books/a': ok(payload()),
      'GET /api/books/a/sync': ok(LOCAL),
      'GET /api/repositories': ok({ repositories: [FIRST] }),
      'GET /api/books/a/details': ok(details()),
      [DUPLICATES()]: NONE_THERE,
    });

    Element.prototype.scrollIntoView = vi.fn();
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    fireEvent.click(await shown('.repository-bar__button--publish'));
    const checking = await findElement('.dialog.details');
    expect(getElement('.dialog__title', checking).textContent).toBe(t('detailsPublishingTitle'));
    const go = await findElement('.details__save');
    await waitFor(() => expect(go).toBeEnabled());
    fireEvent.click(go);
    const publishing = await findElement('.dialog.publish');
    expect(getElement('.dialog__title', publishing).textContent).toBe(t('publishDialogTitle'));
    fireEvent.click(getElement('.publish__cancel'));
    await noDialog();
  });

  it('the push shortcut (⌘K, Ctrl+K here) asks for the push and opens the commit dialog with the changes to send', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]),
      'GET /api/books/a': ok(payload(registers())),
      'GET /api/books/a/sync': ok(TWO_EDITS),
      'POST /api/books/a/sync/check': ok(TWO_EDITS),
      'GET /api/repositories': ok({ repositories: [FIRST] }),
    });

    Element.prototype.scrollIntoView = vi.fn();
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await shown('.repository-bar__button--push');
    fireEvent.keyDown(document.body, { code: 'KeyK', key: 'k', ctrlKey: true });
    const dialog = await findElement('.dialog.commit');
    const push = await findElement('.commit__push', dialog);
    expect(push.textContent).toBe(tc(2, 'commitPush', { n: '2' }));
    await waitFor(() => expect(push).toBeEnabled());
    fireEvent.click(getElement('.commit__cancel', dialog));
    await noDialog();
  });

  it('a chip of the transcript opens the commit dialog at its change', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]),
      'GET /api/books/a': ok(payload(registers())),
      'GET /api/books/a/sync': ok(REJECTED_R2),
      'POST /api/books/a/sync/check': ok(REJECTED_R2),
      'GET /api/repositories': ok({ repositories: [FIRST] }),
    });

    Element.prototype.scrollIntoView = vi.fn();
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await shown('.repository-bar__button--push');
    openPart();
    const chip = await shown('.record[data-record="1"] .record__sync');
    fireEvent.click(chip);
    const dialog = await findElement('.dialog.commit');
    await waitFor(() => expect(getElement('.commit__row--selected', dialog)).toHaveAttribute('data-row', 'record:r2'));
    fireEvent.click(getElement('.commit__cancel', dialog));
    await noDialog();
  });

  it('a record\'s last line opens its history', async () => {
    const written = { at: '2026-11-02T10:00:00Z', by: 'Ivan', action: 'changed' };
    const view = linked({ written: { records: { r2: written }, parts: {}, description: null } });

    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]),
      'GET /api/books/a': ok(payload(registers())),
      'GET /api/books/a/sync': ok(view),
      'POST /api/books/a/sync/check': ok(view),
      'GET /api/repositories': ok({ repositories: [FIRST] }),
      'GET /api/books/a/records/r2/history': ok({ entries: [{ ...written, email: 'ivan@example.org' }] }),
    });

    Element.prototype.scrollIntoView = vi.fn();
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await shown('.repository-bar__button--log');
    openPart();
    fireEvent.click(await shown('.record[data-record="1"] .record__last'));
    const dialog = await findElement('.dialog.history');
    await waitFor(() => expect(queryElement('.history__entry', dialog)).not.toBeNull());
    fireEvent.click(getElement('.history__close', dialog));
    await noDialog();
  });

  it('the bar\'s log button opens the book\'s log', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]),
      'GET /api/books/a': ok(payload(registers())),
      'GET /api/books/a/sync': ok(linked()),
      'POST /api/books/a/sync/check': ok(linked()),
      'GET /api/repositories': ok({ repositories: [FIRST] }),
      [COMMITS]: commitsPage([]),
    });

    Element.prototype.scrollIntoView = vi.fn();
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    fireEvent.click(await shown('.repository-bar__button--log'));
    const dialog = await findElement('.dialog.book-log');
    expect(getElement('.dialog__title', dialog).textContent).toBe(t('logTitle', { book: 'Births 1946' }));
    await waitFor(() => expect(getElement('.book-log__message', dialog).textContent).toBe(t('logEmpty')));
    fireEvent.click(getElement('.book-log__close', dialog));
    await noDialog();
  });

  it('the review page wires the page going away to editing', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]), 'GET /api/books/a': ok(payload(registers())),
    });

    Element.prototype.scrollIntoView = vi.fn();
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await openedBook();
    openPart();
    typedInto();
    fireEvent(window, new Event('pagehide'));
    expect(http.calls.at(-1)).toMatchObject({ method: 'PUT', path: '/api/books/a', keepalive: true });
  });

  it('the scan sits beside the panel at the share the folder remembers, and dragging the divider widens it', () => {
    const http = fakeHttp({ 'GET /api/books': ok([]) });
    renderApp(<ReviewPage />, { http, state: reviewingAppState({ split: 0.3 }) });
    const page = getElement('.review');

    expect([...page.children].map((child) => child.className))
      .toEqual(['review__topbar topbar', 'review__panes panes']);

    const panes = getElement('.panes', page);

    expect([...panes.children].map((child) => child.className))
      .toEqual(['panes__scan scan', 'panes__divider', 'panes__text']);

    expect([...getElement('.panes__text', panes).children].map((child) => child.className))
      .toEqual(['panel', 'banner', 'panes__body']);

    const divider = getElement('.panes__divider');
    expect(tipOf(divider)).toBe(t('dividerTitle'));
    expect(getElement('.panes__scan')).toHaveStyle({ width: '30%' });
    Element.prototype.setPointerCapture = vi.fn();

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      width: 1000,
      top: 0,
      height: 10,
      right: 1000,
      bottom: 10,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    fireEvent.pointerDown(divider, { button: 0, clientX: 0, pointerId: 1 });
    expect(panes).toHaveClass('panes--resizing');
    fireEvent.pointerMove(divider, { clientX: 600, pointerId: 1 });
    expect(getElement('.panes__scan')).toHaveStyle({ width: '60%' });
    vi.restoreAllMocks();
  });
});
