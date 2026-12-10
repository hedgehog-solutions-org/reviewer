import {
  fireEvent, screen, waitFor, within,
} from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import { ChangeState } from '@domain/sync';
import ReviewPage from '@pages/review';
import { reviewingAppState } from '../../support/app-state';
import { details } from '../../support/book-details';
import { entry, payload } from '../../support/books';
import fakeHttp, { ok } from '../../support/fake-http';
import { DUPLICATES, FIRST, NONE_THERE } from '../../support/mount-publish';
import { registers } from '../../support/registers';
import renderApp from '../../support/render-app';
import tipOf from '../../support/tips';
import { TWO_EDITS, edited, withChanges } from '../../support/commit-views';
import { LOCAL, linked } from '../../support/sync-views';

const REJECTED_R2 = withChanges([edited('r1'), edited('r2', { state: ChangeState.Rejected })]);

const NO_BOOKS = 'No transcript could be opened. Each book\'s folder needs a valid transcript (t.json).';

describe('the review page', () => {
  it('a folder with no usable book says so', async () => {
    const http = fakeHttp({ 'GET /api/books': ok([entry('a', { error: true })]) });
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    expect(await screen.findByText(NO_BOOKS)).toHaveClass('transcript__empty');
  });

  it('a folder with a usable book does not say there is none', async () => {
    const http = fakeHttp({ 'GET /api/books': ok([entry('a')]), 'GET /api/books/a': ok(payload()) });
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Book' })).toHaveValue('0'));
    expect(screen.queryByText(NO_BOOKS)).not.toBeInTheDocument();
  });

  it('a value left with a refused save asks before another book is chosen in the list', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a'), entry('b')]),
      'GET /api/books/a': ok(payload(registers())),
      'PUT /api/books/a': { status: 403, payload: { error: 'Read-only.' } },
    });

    Element.prototype.scrollIntoView = vi.fn();
    const { container } = renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Book' })).toHaveValue('0'));
    fireEvent.click(container.querySelector('.part[data-part="p1"] .part__head')!);
    const value = container.querySelector<HTMLElement>('.value[data-key="fields.name"]')!;
    value.focus();
    value.replaceChildren('Ivan');
    fireEvent.change(screen.getByRole('combobox', { name: 'Book' }), { target: { value: '1' } });

    expect(await screen.findByRole('dialog', { name: 'This edit could not be saved' }))
      .toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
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
    fireEvent.click(await screen.findByRole('button', { name: 'Publish' }));
    await screen.findByRole('dialog', { name: 'Check the book’s details before publishing' });
    const go = await screen.findByRole('button', { name: 'Continue' });
    await waitFor(() => expect(go).toBeEnabled());
    fireEvent.click(go);
    expect(await screen.findByRole('dialog', { name: 'Publish this book' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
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
    await screen.findByRole('button', { name: /^Send your changes/ });
    fireEvent.keyDown(document.body, { code: 'KeyK', key: 'k', ctrlKey: true });
    const dialog = await screen.findByRole('dialog', { name: 'Push to Example Repository' });
    const push = await within(dialog).findByRole('button', { name: 'Push 2 changes' });
    await waitFor(() => expect(push).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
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
    const { container } = renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await screen.findByRole('button', { name: /^Send your changes/ });
    fireEvent.click(container.querySelector('.part[data-part="p1"] .part__head')!);

    const chip = await waitFor(() => {
      const found = container.querySelector<HTMLElement>('.record[data-record="1"] .record__sync');
      expect(found).toBeVisible();

      return found!;
    });

    fireEvent.click(chip);
    const dialog = await screen.findByRole('dialog', { name: 'Push to Example Repository' });

    await waitFor(() => expect(within(dialog).getByRole('option', { name: /Record r2/ }))
      .toHaveAttribute('aria-selected', 'true'));

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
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
      'GET /api/books/a/records/r2/history': ok({ entries: [written] }),
    });

    Element.prototype.scrollIntoView = vi.fn();
    const { container } = renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await screen.findByRole('button', { name: 'History of changes' });
    fireEvent.click(container.querySelector('.part[data-part="p1"] .part__head')!);

    const line = await waitFor(() => {
      const found = container.querySelector<HTMLElement>('.record[data-record="1"] .record__last');
      expect(found).toBeVisible();

      return found!;
    });

    fireEvent.click(line);
    const dialog = await screen.findByRole('dialog', { name: 'History of record 2 · Olena Koval' });
    await waitFor(() => expect(dialog.querySelector('.history__entry')).not.toBeNull());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('the bar\'s log button opens the book\'s log', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]),
      'GET /api/books/a': ok(payload(registers())),
      'GET /api/books/a/sync': ok(linked()),
      'POST /api/books/a/sync/check': ok(linked()),
      'GET /api/repositories': ok({ repositories: [FIRST] }),
      'GET /api/books/a/log': ok({ entries: [], next: null }),
    });

    Element.prototype.scrollIntoView = vi.fn();
    renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    fireEvent.click(await screen.findByRole('button', { name: 'History of changes' }));
    const dialog = await screen.findByRole('dialog', { name: 'History of changes · Births 1946' });
    await within(dialog).findByText('Nothing has been done in this book yet.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('the review page wires the page going away to editing', async () => {
    const http = fakeHttp({
      'GET /api/books': ok([entry('a')]), 'GET /api/books/a': ok(payload(registers())),
    });

    Element.prototype.scrollIntoView = vi.fn();
    const { container } = renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Book' })).toHaveValue('0'));
    fireEvent.click(container.querySelector('.part[data-part="p1"] .part__head')!);
    const value = container.querySelector<HTMLElement>('.value[data-key="fields.name"]')!;
    value.focus();
    value.replaceChildren('Ivan');
    fireEvent(window, new Event('pagehide'));
    expect(http.calls.at(-1)).toMatchObject({ method: 'PUT', path: '/api/books/a', keepalive: true });
  });

  it('shows the top bar, then the scan beside the panel, the notice and the transcript', () => {
    const http = fakeHttp({ 'GET /api/books': ok([]) });
    const { container } = renderApp(<ReviewPage />, { http, state: reviewingAppState() });
    const page = container.querySelector('.review')!;

    expect([...page.children].map((child) => child.className))
      .toEqual(['review__topbar topbar', 'review__panes panes']);

    const panes = page.querySelector('.panes')!;

    expect([...panes.children].map((child) => child.className))
      .toEqual(['panes__scan scan', 'panes__divider', 'panes__text']);

    expect([...panes.querySelector('.panes__text')!.children].map((child) => child.className))
      .toEqual(['panel', 'banner', 'panes__body']);
  });

  it('the divider says what dragging it does', () => {
    const http = fakeHttp({ 'GET /api/books': ok([]) });
    const { container } = renderApp(<ReviewPage />, { http, state: reviewingAppState() });

    expect(tipOf(container.querySelector('.panes__divider'))).toBe(
      'Drag to give the scan or the transcript more room. Double click: half and half',
    );
  });

  it('the scan is given the share of the width the folder remembers', () => {
    const http = fakeHttp({ 'GET /api/books': ok([]) });
    const state = reviewingAppState({ split: 0.3 });
    const { container } = renderApp(<ReviewPage />, { http, state });
    expect(container.querySelector('.panes__scan')).toHaveStyle({ width: '30%' });
  });

  it('dragging the divider gives the scan more width and marks the panes as being resized', () => {
    const http = fakeHttp({ 'GET /api/books': ok([]) });
    const state = reviewingAppState({ split: 0.3 });
    const { container } = renderApp(<ReviewPage />, { http, state });
    const divider = container.querySelector('.panes__divider')!;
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
    expect(container.querySelector('.panes')).toHaveClass('panes--resizing');
    fireEvent.pointerMove(divider, { clientX: 600, pointerId: 1 });
    expect(container.querySelector('.panes__scan')).toHaveStyle({ width: '60%' });
    vi.restoreAllMocks();
  });
});
