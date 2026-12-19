import { act, waitFor } from '@testing-library/preact';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import { useState } from 'preact/hooks';
import { setupRerender, teardown } from 'preact/test-utils';
import type { RawAnswer } from '@api/answer';
import type { Place } from '@typings/app';
import Dialog from '@components/dialog';
import { useReview } from '@contexts/review';
import { appState, reviewingAppState } from '../../support/app-state';
import {
  entry, onePart, payload, twoParts,
} from '../../support/books';
import deferred from '../../support/deferred';
import fakeHttp, {
  type FakeHttp, type Route, ok, callsBesidesStartReads,
} from '../../support/fake-http';
import renderApp from '../../support/render-app';
import { ReviewProbe, ReviewProviders, press } from '../../support/review-probe';
import flush from '../../support/flush';
import { findProbeReading, probeReading } from '../../support/probe-reading';
import { t } from '../../support/words';

// WHY: the review probe adds this to the notice line of an error.
const ERROR = ' (error)';
const NO_SUCH_BOOK = 'No such book.';
const BROKEN = 'Broken.';
const LIST = ok([entry('a'), entry('b'), entry('c')]);

const BOOKS = {
  'GET /api/books': LIST,
  'GET /api/books/a': ok(payload(twoParts('Book A'))),
  'GET /api/books/b': ok(payload(onePart('Book B'))),
  'GET /api/books/c': ok(payload(twoParts('Book C'))),
};

const mount = (
  routes: Readonly<Record<string, Route>> = {},
  position: Place | null = null,
  bookLeave?: () => Promise<boolean>,
) => {
  const http = fakeHttp({ ...BOOKS, ...routes });
  const ui = <ReviewProviders><ReviewProbe bookLeave={bookLeave} /></ReviewProviders>;

  return { http, ...renderApp(ui, { http, state: reviewingAppState({ position }) }) };
};

const asked = (http: FakeHttp) => (
  callsBesidesStartReads(http).map((call) => `${call.method} ${call.path}`)
);

describe('<ReviewProvider>', () => {
  afterEach(() => vi.restoreAllMocks());

  describe('entering', () => {
    it('entering goes to the remembered book and record, and shows that record', async () => {
      const { http } = mount({}, { book: 'b', record: 'd2' });
      await findProbeReading('record', 'd2');
      expect(probeReading('book')).toBe('b at 1');
      expect(probeReading('revealed')).toBe('1#1');
      expect(probeReading('landed')).toBe('placed#1');
      expect(asked(http)).toEqual(['GET /api/books', 'GET /api/books/b']);
    });

    it('entering with no remembered place goes to the first usable book at its first record', async () => {
      mount({ 'GET /api/books': ok([entry('x', { error: true }), entry('a')]) });
      await findProbeReading('book', 'a at 1');
      expect(probeReading('record')).toBe('r1');
      expect(probeReading('open')).toBe('');
      expect(probeReading('revealed')).toBe('-');
      expect(probeReading('landed')).toBe('fresh#1');
    });

    it('a remembered book no longer listed leaves entering at the first usable book', async () => {
      mount({}, { book: 'gone', record: 'r1' });
      await findProbeReading('book', 'a at 0');
    });

    it('a remembered book the server refuses says why and leaves entering at the first usable book', async () => {
      const gone = { status: 404, payload: { error: NO_SUCH_BOOK } };
      mount({ 'GET /api/books/b': gone }, { book: 'b', record: 'd1' });
      await findProbeReading('book', 'a at 0');
      expect(probeReading('notice')).toBe(`${t('cannotOpen', { name: 'b', reason: NO_SUCH_BOOK })}${ERROR}`);
    });

    it('a folder with no usable book opens none', async () => {
      const { http } = mount({ 'GET /api/books': ok([entry('x', { error: true })]) });
      await findProbeReading('listed', 'yes');
      await flush();
      expect(probeReading('book')).toBe('- at -1');
      expect(asked(http)).toEqual(['GET /api/books']);
    });

    it('a list the server refuses is an empty list', async () => {
      mount({ 'GET /api/books': { status: 500, payload: { error: 'disk' } } });
      await findProbeReading('listed', 'yes');
      expect(probeReading('books')).toBe('');
    });

    it('entering while the server does not list the books says it is not responding', async () => {
      mount({ 'GET /api/books': new Error('offline') });
      await findProbeReading('app error', t('notResponding'));
    });

    it('entering while the server does not send the book says it is not responding', async () => {
      mount({ 'GET /api/books/b': new Error('offline') }, { book: 'b', record: 'd1' });
      await findProbeReading('app error', t('notResponding'));
      expect(probeReading('book')).toBe('- at -1');
    });

    it('the page is being entered until its first book is on it, listed or not', async () => {
      const list = deferred<RawAnswer>();
      const book = deferred<RawAnswer>();
      mount({ 'GET /api/books': () => list.promise, 'GET /api/books/a': () => book.promise });
      expect(probeReading('entering')).toBe('yes');
      await act(async () => list.resolve(LIST));
      await findProbeReading('listed', 'yes');
      expect(probeReading('entering')).toBe('yes');
      await act(async () => book.resolve(ok(payload(twoParts('Book A')))));
      await findProbeReading('book', 'a at 0');
      expect(probeReading('entering')).toBe('no');
    });

    it('entering ends when no book can be opened', async () => {
      mount({ 'GET /api/books': ok([entry('x', { error: true })]) });
      await findProbeReading('entering', 'no');
      expect(probeReading('book')).toBe('- at -1');
    });

    it('entering ends when the only book is refused', async () => {
      mount({
        'GET /api/books': ok([entry('a')]),
        'GET /api/books/a': { status: 422, payload: { error: BROKEN } },
      });

      await findProbeReading('entering', 'no');
      expect(probeReading('notice')).toBe(`${t('cannotOpen', { name: 'a', reason: BROKEN })}${ERROR}`);
    });

    it('entering ends when the server does not answer', async () => {
      mount({ 'GET /api/books': new Error('offline') });
      await findProbeReading('entering', 'no');
      expect(probeReading('listed')).toBe('no');
    });

    it('a book opened later is no entering again', async () => {
      const late = deferred<RawAnswer>();
      mount({ 'GET /api/books/b': () => late.promise });
      await findProbeReading('book', 'a at 0');
      press('open b');
      await flush();
      expect(probeReading('entering')).toBe('no');
      await act(async () => late.resolve(ok(payload(onePart('Book B')))));
      await findProbeReading('book', 'b at 1');
    });
  });

  describe('opening', () => {
    it('opening a book the server refuses says why and keeps the open book', async () => {
      mount({ 'GET /api/books/b': { status: 422, payload: { error: BROKEN } } });
      await findProbeReading('book', 'a at 0');
      press('open b');
      await findProbeReading('notice', `${t('cannotOpen', { name: 'b', reason: BROKEN })}${ERROR}`);
      expect(probeReading('book')).toBe('a at 0');
    });

    it('a book that cannot be read is not asked for', async () => {
      const { http } = mount({ 'GET /api/books': ok([entry('a'), entry('b', { error: true })]) });
      await findProbeReading('book', 'a at 0');
      press('open b');
      await flush();
      expect(asked(http)).not.toContain('GET /api/books/b');
    });

    it('reading the open book again stays at the selected record', async () => {
      const { http } = mount();
      await findProbeReading('book', 'a at 0');
      press('select r3');
      press('reopen');
      await waitFor(() => expect(asked(http).filter((call) => call === 'GET /api/books/a')).toHaveLength(2));
      await flush();
      expect(probeReading('record')).toBe('r3');
    });

    it('reading the open book again after the list moved it reads that book', async () => {
      let listing = 0;

      const { http } = mount({
        'GET /api/books': () => {
          listing += 1;

          return listing === 1 ? LIST : ok([entry('c'), entry('b'), entry('a')]);
        },
      });

      await findProbeReading('book', 'a at 0');
      press('list');
      await findProbeReading('book', 'a at 2');
      press('reopen');
      await waitFor(() => expect(asked(http).filter((call) => call === 'GET /api/books/a')).toHaveLength(2));
      await flush();
      expect(asked(http)).not.toContain('GET /api/books/c');
      expect(probeReading('book')).toBe('a at 2');
    });

    it('reading the open book again when the list no longer has it still reads it', async () => {
      let listing = 0;

      const { http } = mount({
        'GET /api/books': () => {
          listing += 1;

          return listing === 1 ? LIST : ok([entry('b'), entry('c')]);
        },
        'GET /api/books/a': () => ok(payload(twoParts('Book A'), { version: `v${listing}` })),
      });

      await findProbeReading('book', 'a at 0');
      press('list');
      await findProbeReading('book', 'a at -1');
      press('reopen');
      await findProbeReading('version', 'v2');
      expect(asked(http).filter((call) => call === 'GET /api/books/a')).toHaveLength(2);
    });

    it('listing the books again takes the list the server answers', async () => {
      let listing = 0;

      mount({
        'GET /api/books': () => {
          listing += 1;

          return ok(listing === 1 ? [entry('a')] : [entry('a'), entry('z')]);
        },
      });

      await findProbeReading('book', 'a at 0');
      press('list');
      await findProbeReading('books', 'a:0/3, z:0/3');
    });

    it('a record shown is selected, its part unfolded and brought into view', async () => {
      mount();
      await findProbeReading('book', 'a at 0');
      press('show r3');
      await findProbeReading('record', 'r3');
      expect(probeReading('open')).toBe('p2');
      expect(probeReading('revealed')).toMatch(/^2#/);
    });

    it('a document handed in is the open book, at the same record', async () => {
      mount();
      await findProbeReading('book', 'a at 0');
      press('take for a');
      await findProbeReading('version', 'v9');
      expect(probeReading('record')).toBe('d1');
    });
  });

  describe('a value written to the open book', () => {
    it('a value taken by the server is the book\'s text for it, with the version the server gave', async () => {
      mount();
      await findProbeReading('book', 'a at 0');
      press('keep book');
      press('take value');
      await findProbeReading('version', 'v5');
      expect(probeReading('name r1')).toBe('Ivan');
    });

    it('a value taken keeps the place, the parts unfolded and does not count as the book read again', async () => {
      mount();
      await findProbeReading('book', 'a at 0');
      press('select r2');
      await findProbeReading('record', 'r2');
      press('keep book');
      press('take value');
      await findProbeReading('version', 'v5');
      expect(probeReading('record')).toBe('r2');
      expect(probeReading('open')).toBe('p1');
      expect(probeReading('landed')).toMatch(/\w+#1/);
    });

    it('a value taken for a book no longer open is dropped', async () => {
      mount();
      await findProbeReading('book', 'a at 0');
      press('keep book');
      press('open b');
      await findProbeReading('book', 'b at 1');
      press('take value');
      await flush();
      expect(probeReading('version')).toBe('v1');
      expect(probeReading('name r1')).toBe('Name d1');
    });

    it('a value taken after the open book was read again is dropped', async () => {
      mount();
      await findProbeReading('book', 'a at 0');
      press('keep book');
      press('take for a');
      await findProbeReading('version', 'v9');
      press('take value');
      await flush();
      expect(probeReading('version')).toBe('v9');
    });

    it('a tick answered after a value was taken is still taken', async () => {
      const late = deferred<RawAnswer>();
      mount({ 'PUT /api/books/a/done': () => late.promise });
      await findProbeReading('book', 'a at 0');
      press('tick r1');
      press('keep book');
      press('take value');
      await findProbeReading('version', 'v5');
      await act(async () => late.resolve(ok({ done: ['r1'] })));
      await findProbeReading('done', 'r1');
    });

    it('the controls can be asked to be drawn again from the state', async () => {
      mount();
      await findProbeReading('book', 'a at 0');
      press('redraw');
      await findProbeReading('redrawn', '1');
    });
  });

  describe('an answer for a book that is no longer open is dropped', () => {
    it('a document handed in for a book no longer open is dropped', async () => {
      mount();
      await findProbeReading('book', 'a at 0');
      press('open b');
      await findProbeReading('book', 'b at 1');
      press('take for a');
      await flush();
      expect(probeReading('version')).toBe('v1');
      expect(probeReading('title')).toBe('Book B');
    });

    it('a reopening answered after a newer document was handed in is dropped', async () => {
      const late = deferred<RawAnswer>();
      let reads = 0;

      mount({
        'GET /api/books/a': () => {
          reads += 1;

          return reads === 1 ? ok(payload(twoParts('Book A'))) : late.promise;
        },
      });

      await findProbeReading('book', 'a at 0');
      press('reopen');
      press('take for a');
      await findProbeReading('version', 'v9');
      await act(async () => late.resolve(ok(payload(twoParts('Book A'), { version: 'v-old' }))));
      await flush();
      expect(probeReading('version')).toBe('v9');
    });

    it('an opening answered after the list was read again opens the book asked for', async () => {
      const late = deferred<RawAnswer>();
      let listing = 0;

      mount({
        'GET /api/books': () => {
          listing += 1;

          return listing === 1 ? LIST : ok([entry('b'), entry('c'), entry('a')]);
        },
        'GET /api/books/b': () => late.promise,
      });

      await findProbeReading('book', 'a at 0');
      press('open b');
      press('list');
      await findProbeReading('books', 'b:0/3, c:0/3, a:0/3');
      await act(async () => late.resolve(ok(payload(onePart('Book B')))));
      await findProbeReading('book', 'b at 0');
      expect(probeReading('title')).toBe('Book B');
    });

    it('an opening answered after another book was chosen is dropped', async () => {
      const late = deferred<RawAnswer>();
      mount({ 'GET /api/books/b': () => late.promise });
      await findProbeReading('book', 'a at 0');
      press('open b');
      press('open c');
      await findProbeReading('book', 'c at 2');
      await act(async () => late.resolve(ok(payload(onePart('Book B')))));
      await flush();
      expect(probeReading('book')).toBe('c at 2');
    });

    it('a reopening answered after another book was opened is dropped', async () => {
      const late = deferred<RawAnswer>();
      let reads = 0;

      mount({
        'GET /api/books/a': () => {
          reads += 1;

          return reads === 1 ? ok(payload(twoParts('Book A'))) : late.promise;
        },
      });

      await findProbeReading('book', 'a at 0');
      press('reopen');
      press('open b');
      await findProbeReading('book', 'b at 1');
      await act(async () => late.resolve(ok(payload(twoParts('Book A')))));
      await flush();
      expect(probeReading('book')).toBe('b at 1');
    });

    it('an answer that comes after the review page has gone opens nothing', async () => {
      const list = deferred<RawAnswer>();
      const { http, unmount } = mount({ 'GET /api/books': () => list.promise });
      await waitFor(() => expect(asked(http)).toEqual(['GET /api/books']));
      unmount();
      await act(async () => list.resolve(LIST));
      await flush();
      expect(asked(http)).toEqual(['GET /api/books']);
    });
  });

  describe('choosing another book', () => {
    it('choosing a book in the list opens it', async () => {
      mount();
      await findProbeReading('book', 'a at 0');
      press('choose b');
      await findProbeReading('book', 'b at 1');
    });

    it('choosing a book asks first whether the open book may be left', async () => {
      const bookLeave = vi.fn(async () => true);
      mount({}, null, bookLeave);
      await findProbeReading('book', 'a at 0');
      press('guard');
      press('choose b');
      await findProbeReading('book', 'b at 1');
      expect(bookLeave).toHaveBeenCalledOnce();
    });

    it('the open book is kept when it may not be left', async () => {
      const { http } = mount({}, null, async () => false);
      await findProbeReading('book', 'a at 0');
      press('guard');
      press('choose b');
      await flush();
      expect(asked(http)).not.toContain('GET /api/books/b');
    });

    it('choosing a book the server refuses says why and keeps the open book', async () => {
      mount({ 'GET /api/books/b': { status: 422, payload: { error: BROKEN } } });
      await findProbeReading('book', 'a at 0');
      press('choose b');
      await findProbeReading('notice', `${t('cannotOpen', { name: 'b', reason: BROKEN })}${ERROR}`);
      expect(probeReading('book')).toBe('a at 0');
    });

    it('choosing a book the server does not answer says nothing and keeps the open book', async () => {
      const { http } = mount({ 'GET /api/books/b': new Error('offline') });
      await findProbeReading('book', 'a at 0');
      press('choose b');
      await waitFor(() => expect(asked(http)).toContain('GET /api/books/b'));
      await flush();
      expect(probeReading('notice')).toBe('-');
      expect(probeReading('book')).toBe('a at 0');
    });

    it('switching book waits while an action holds the transcript', async () => {
      const { http } = mount();
      await findProbeReading('book', 'a at 0');
      press('lock');
      await findProbeReading('locked', 'yes');
      press('choose b');
      await flush();
      expect(asked(http)).not.toContain('GET /api/books/b');
      press('unlock');
      await findProbeReading('locked', 'no');
      press('choose b');
      await findProbeReading('book', 'b at 1');
    });

    it('switching book waits while leaving the open book is being asked', async () => {
      const answer = deferred<boolean>();
      const bookLeave = vi.fn(() => answer.promise);
      mount({}, null, bookLeave);
      await findProbeReading('book', 'a at 0');
      press('guard');
      press('choose b');
      press('choose b');
      expect(bookLeave).toHaveBeenCalledOnce();
      await act(async () => answer.resolve(true));
      await findProbeReading('book', 'b at 1');
    });
  });

  describe('leaving', () => {
    const backRoutes = { 'PUT /api/position': ok({}), 'POST /api/close': ok(appState()) };

    it('going back to the folders sends the position before the folder is closed', async () => {
      const { http } = mount(backRoutes);
      await findProbeReading('book', 'a at 0');
      press('select r2');
      press('back');
      await findProbeReading('page', 'home');
      const sent = callsBesidesStartReads(http).filter((call) => call.method !== 'GET');

      expect(sent).toEqual([
        { method: 'PUT', path: '/api/position', body: { book: 'a', record: 'r2' } },
        { method: 'POST', path: '/api/close', body: undefined },
      ]);
    });

    it('going back to the folders stays when the open book may not be left', async () => {
      const { http } = mount(backRoutes, null, async () => false);
      await findProbeReading('book', 'a at 0');
      press('guard');
      press('back');
      await flush();
      expect(callsBesidesStartReads(http).filter((call) => call.method !== 'GET')).toEqual([]);
      expect(probeReading('page')).toBe('review');
    });

    it('leaving answers every open dialog as cancelled', async () => {
      const cancelled = vi.fn();

      const Asking = () => {
        const [open, setOpen] = useState(true);

        const cancel = () => {
          cancelled();
          setOpen(false);
        };

        return open ? <Dialog title="Asking" onCancel={cancel} mayCancel={false} /> : null;
      };

      const http = fakeHttp({ ...BOOKS, ...backRoutes });

      const ui = (
        <ReviewProviders>
          <ReviewProbe />
          <Asking />
        </ReviewProviders>
      );

      renderApp(ui, { http, state: reviewingAppState() });
      await findProbeReading('book', 'a at 0');
      press('back');
      await findProbeReading('page', 'home');
      expect(cancelled).toHaveBeenCalledOnce();
    });

    it('closing the window sends the position first', async () => {
      const order: string[] = [];

      const closeNow = vi.fn(async () => {
        order.push('close');
      });

      const http = fakeHttp({
        ...BOOKS,
        'PUT /api/position': () => {
          order.push('position');

          return ok({});
        },
      });

      const { host } = renderApp(<ReviewProviders><ReviewProbe /></ReviewProviders>, {
        http, state: reviewingAppState(), desktop: { close_now: closeNow },
      });

      await findProbeReading('book', 'a at 0');

      await act(async () => {
        await host.reviewerRequestClose?.();
      });

      expect(asked(http)).toContain('PUT /api/position');
      expect(order).toEqual(['position', 'close']);
    });

    it('closing the window the moment the review page has gone asks nothing of that page', async () => {
      const bookLeave = vi.fn(async () => true);
      let leavePage = () => {};

      const Shown = () => {
        const [shown, setShown] = useState(true);
        leavePage = () => setShown(false);
        const page = <ReviewProviders><ReviewProbe bookLeave={bookLeave} /></ReviewProviders>;

        return shown ? page : null;
      };

      const { host } = renderApp(<Shown />, { http: fakeHttp(BOOKS), state: reviewingAppState() });
      await findProbeReading('book', 'a at 0');
      press('guard');
      const drawNow = setupRerender();

      try {
        leavePage();
        drawNow();
        await host.reviewerRequestClose?.();
      } finally {
        teardown();
      }

      expect(bookLeave).not.toHaveBeenCalled();
    });
  });

  describe('the address of a scan', () => {
    const Address = () => {
      const review = useReview();

      return <p>{`address: ${review.scanUrl('a 1.jpg')}`}</p>;
    };

    it('the address of a scan is under the open book and escapes the scan\'s name', async () => {
      renderApp(
        <ReviewProviders>
          <ReviewProbe />
          <Address />
        </ReviewProviders>,
        { http: fakeHttp(BOOKS), state: reviewingAppState() },
      );

      await findProbeReading('book', 'a at 0');
      expect(probeReading('address')).toBe('/scans/a/a%201.jpg');
    });
  });
});
