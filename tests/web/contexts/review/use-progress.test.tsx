import { act } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import type { RawAnswer } from '@api/answer';
import { reviewingAppState } from '../../support/app-state';
import {
  entry, onePart, payload, twoParts,
} from '../../support/books';
import deferred from '../../support/deferred';
import fakeHttp, { type Route, ok } from '../../support/fake-http';
import renderApp from '../../support/render-app';
import { ReviewProbe, ReviewProviders, press } from '../../support/review-probe';
import flush from '../../support/flush';
import { findProbeReading, probeReading } from '../../support/probe-reading';
import { t } from '../../support/words';

const DISK_FULL = 'Disk full.';
const READ_ONLY = 'Read-only.';
// WHY: the review probe adds this to the notice line of an error.
const ERROR = ' (error)';

const mount = async (routes: Readonly<Record<string, Route>>) => {
  const http = fakeHttp({
    'GET /api/books': ok([entry('a'), entry('b')]),
    'GET /api/books/a': ok(payload(twoParts())),
    'GET /api/books/b': ok(payload(onePart())),
    ...routes,
  });

  renderApp(
    <ReviewProviders><ReviewProbe /></ReviewProviders>,
    { http, state: reviewingAppState() },
  );

  await findProbeReading('book', 'a at 0');

  return http;
};

const lastBody = (http: ReturnType<typeof fakeHttp>, path: string) => (
  http.calls.filter((call) => call.path === path).at(-1)?.body
);

describe('useProgress()', () => {
  describe('ticking a record as done', () => {
    it('a tick is sent, and the records done are those the server answers', async () => {
      const http = await mount({ 'PUT /api/books/a/done': ok({ done: ['r1'] }) });
      press('tick r1');
      await findProbeReading('done', 'r1');
      expect(lastBody(http, '/api/books/a/done')).toEqual({ record: 'r1', done: true });
      expect(probeReading('books')).toBe('a:1/3, b:0/3');
    });

    it('a tick the server takes is applied to the review: the next record is selected', async () => {
      await mount({ 'PUT /api/books/a/done': ok({ done: ['r1'] }) });
      press('tick r1');
      await findProbeReading('record', 'r2');
    });

    it('a tick the server refuses goes back and says why', async () => {
      await mount({ 'PUT /api/books/a/done': { status: 500, payload: { error: DISK_FULL } } });
      press('tick r1');
      await findProbeReading('notice', `${t('notSaved', { reason: DISK_FULL })}${ERROR}`);
      expect(probeReading('done')).toBe('');
      expect(probeReading('record')).toBe('r1');
    });

    it('a tick the server does not answer goes back and says it is not responding', async () => {
      await mount({ 'PUT /api/books/a/done': new Error('offline') });
      press('tick r1');

      await findProbeReading('notice', `${t('notSaved', { reason: t('notRespondingShort') })}${ERROR}`);

      expect(probeReading('done')).toBe('');
    });

    it('a refused tick has the controls drawn again from the ticks kept', async () => {
      await mount({ 'PUT /api/books/a/done': { status: 500, payload: { error: DISK_FULL } } });
      expect(probeReading('redrawn')).toBe('0');
      press('tick r1');
      await findProbeReading('redrawn', '1');
    });

    it('an untick is sent as not done', async () => {
      const http = await mount({ 'PUT /api/books/a/done': ok({ done: [] }) });
      press('untick r1');
      await flush();
      expect(lastBody(http, '/api/books/a/done')).toEqual({ record: 'r1', done: false });
    });
  });

  describe('a part\'s status', () => {
    it('a status the server accepts is the part\'s status, with the book\'s new version', async () => {
      const http = await mount({ 'PUT /api/books/a/status': ok({ version: 'v2' }) });
      press('p1 done');
      await findProbeReading('status p1', 'done');
      expect(probeReading('version')).toBe('v2');
      expect(lastBody(http, '/api/books/a/status')).toEqual({ version: 'v1', part: 'p1', status: 'done' });
    });

    it('a status the server refuses stays as it was and says why', async () => {
      await mount({ 'PUT /api/books/a/status': { status: 403, payload: { error: READ_ONLY } } });
      press('p1 done');
      await findProbeReading('notice', `${t('notSaved', { reason: READ_ONLY })}${ERROR}`);
      expect(probeReading('status p1')).toBe('-');
    });

    it('a refused status has the controls drawn again from the statuses kept', async () => {
      await mount({ 'PUT /api/books/a/status': { status: 403, payload: { error: READ_ONLY } } });
      press('p1 done');
      await findProbeReading('redrawn', '1');
    });

    it('a status that meets a book changed on disk says so and reads the book again', async () => {
      let reads = 0;

      const http = await mount({
        'GET /api/books/a': () => {
          reads += 1;

          return ok(payload(twoParts(), { version: `v${reads}` }));
        },
        'PUT /api/books/a/status': { status: 409, payload: { error: 'changed' } },
      });

      press('p1 done');
      await findProbeReading('version', 'v2');

      expect(probeReading('notice')).toBe(`${t('conflictStatus')}${ERROR}`);

      expect(http.calls.filter((call) => call.path === '/api/books/a')).toHaveLength(2);
    });

    it('a status that meets a book changed on disk has the controls drawn again from the book read again', async () => {
      let reads = 0;

      await mount({
        'GET /api/books/a': () => {
          reads += 1;

          return ok(payload(twoParts(), { version: `v${reads}` }));
        },
        'PUT /api/books/a/status': { status: 409, payload: { error: 'changed' } },
      });

      press('p1 done');
      await findProbeReading('version', 'v2');
      await findProbeReading('redrawn', '1');
    });
  });

  describe('an answer for a book that is no longer open is dropped', () => {
    it('a tick answered after another book was opened is dropped', async () => {
      const late = deferred<RawAnswer>();
      await mount({ 'PUT /api/books/a/done': () => late.promise });
      press('tick r1');
      press('open b');
      await findProbeReading('book', 'b at 1');
      await act(async () => late.resolve(ok({ done: ['r1'] })));
      await flush();
      expect(probeReading('done')).toBe('');
      expect(probeReading('record')).toBe('d1');
    });

    it('a refused tick answered after another book was opened says nothing', async () => {
      const late = deferred<RawAnswer>();
      await mount({ 'PUT /api/books/a/done': () => late.promise });
      press('tick r1');
      press('open b');
      await findProbeReading('book', 'b at 1');
      await act(async () => late.resolve({ status: 500, payload: { error: DISK_FULL } }));
      await flush();
      expect(probeReading('notice')).toBe('-');
    });

    it('a status answered after another book was opened is dropped', async () => {
      const late = deferred<RawAnswer>();
      await mount({ 'PUT /api/books/a/status': () => late.promise });
      press('p1 done');
      press('open b');
      await findProbeReading('book', 'b at 1');
      await act(async () => late.resolve(ok({ version: 'v2' })));
      await flush();
      expect(probeReading('version')).toBe('v1');
    });
  });

  describe('an answer for the open book read again meanwhile', () => {
    it('a tick answered after the book was read again is counted', async () => {
      const late = deferred<RawAnswer>();
      let reads = 0;

      await mount({
        'PUT /api/books/a/done': () => late.promise,
        'GET /api/books/a': () => {
          reads += 1;

          return ok(payload(twoParts(), { version: `v${reads}` }));
        },
      });

      press('tick r1');
      press('reopen');
      await findProbeReading('version', 'v2');
      await act(async () => late.resolve(ok({ done: ['r1'] })));
      await findProbeReading('done', 'r1');
      expect(probeReading('record')).toBe('r2');
    });

    it('a tick answered after the book was read again without its record takes the records done, moving nothing', async () => {
      const late = deferred<RawAnswer>();
      await mount({ 'PUT /api/books/a/done': () => late.promise });
      press('tick r1');
      press('take for a');
      await findProbeReading('version', 'v9');
      await act(async () => late.resolve(ok({ done: ['r1'] })));
      await findProbeReading('done', 'r1');
      expect(probeReading('record')).toBe('d1');
    });
  });
});
