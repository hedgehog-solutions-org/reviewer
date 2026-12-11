import { act } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { reviewingAppState } from '../../support/app-state';
import { entry, payload, twoParts } from '../../support/books';
import fakeHttp, { type Route, ok } from '../../support/fake-http';
import { probeReading } from '../../support/probe-reading';
import renderApp from '../../support/render-app';
import { ReviewProbe, ReviewProviders, press } from '../../support/review-probe';

const mount = (position: Route = ok({})) => {
  const http = fakeHttp({
    'GET /api/books': ok([entry('a'), entry('b')]),
    'GET /api/books/a': ok(payload(twoParts())),
    'GET /api/books/b': ok(payload(twoParts())),
    'PUT /api/position': position,
  });

  renderApp(
    <ReviewProviders><ReviewProbe /></ReviewProviders>,
    { http, state: reviewingAppState() },
  );

  return http;
};

const wait = (ms: number) => act(async () => {
  await vi.advanceTimersByTimeAsync(ms);
});

const sent = (http: ReturnType<typeof fakeHttp>) => (
  http.calls.filter((call) => call.path === '/api/position').map((call) => call.body)
);

describe('usePosition()', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('the place is sent a moment after the selection settles', async () => {
    const http = mount();
    await wait(0);
    expect(probeReading('record')).toBe('r1');
    await wait(599);
    expect(sent(http)).toEqual([]);
    await wait(1);
    expect(sent(http)).toEqual([{ book: 'a', record: 'r1' }]);
  });

  it('records selected one after another within the moment send only the last place', async () => {
    const http = mount();
    await wait(0);
    await wait(300);
    press('select r2');
    await wait(300);
    press('select r3');
    await wait(600);
    expect(sent(http)).toEqual([{ book: 'a', record: 'r3' }]);
  });

  it('the place last sent is not sent again', async () => {
    const http = mount();
    await wait(0);
    await wait(600);
    press('select r2');
    await wait(600);
    press('select r1');
    await wait(600);
    press('open a');
    await wait(0);
    await wait(600);

    expect(sent(http)).toEqual([
      { book: 'a', record: 'r1' },
      { book: 'a', record: 'r2' },
      { book: 'a', record: 'r1' },
    ]);
  });

  it('another book is another place', async () => {
    const http = mount();
    await wait(0);
    await wait(600);
    press('open b');
    await wait(0);
    await wait(600);
    expect(sent(http)).toEqual([{ book: 'a', record: 'r1' }, { book: 'b', record: 'r1' }]);
  });

  it('a place the server does not save is let go without a word', async () => {
    const http = mount(new Error('offline'));
    await wait(0);
    await wait(600);
    expect(sent(http)).toHaveLength(1);
    expect(probeReading('notice')).toBe('-');
  });
});
