import { renderHook, waitFor } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import type { RawAnswer } from '@api/answer';
import AppApi from '@api/app';
import useRequest from '@contexts/services/use-request';
import { appState } from '../../support/app-state';
import deferred from '../../support/deferred';
import fakeHttp, { type Route, ok } from '../../support/fake-http';

const stateRequest = (route: Route) => {
  const app = new AppApi(fakeHttp({ 'GET /api/state': route }));

  return renderHook(() => useRequest(() => app.get())).result;
};

describe('useRequest()', () => {
  it('a request the server never answers gives no answer and is no longer loading', async () => {
    const request = stateRequest(new Error('offline'));
    expect(await request.current.run()).toBeNull();
    await waitFor(() => expect(request.current.loading).toBe(false));
  });

  it('an answer the page cannot read is no answer', async () => {
    const request = stateRequest(ok({ folder: 7 }));
    expect(await request.current.run()).toBeNull();
  });

  it('an answer, a refusal included, is given as it came', async () => {
    const request = stateRequest({ status: 400, payload: { error: 'no' } });
    const answer = await request.current.run();
    expect(answer?.refusal?.error).toBe('no');
  });

  it('a request is loading while it waits for the server', async () => {
    const answer = deferred<RawAnswer>();
    const request = stateRequest(() => answer.promise);
    const run = request.current.run();
    await waitFor(() => expect(request.current.loading).toBe(true));
    answer.resolve(ok(appState()));
    expect((await run)?.data).toEqual(appState());
    await waitFor(() => expect(request.current.loading).toBe(false));
  });

  it('requests started together are loading until every one has answered', async () => {
    const answers = [deferred<RawAnswer>(), deferred<RawAnswer>()];
    let asked = 0;

    const request = stateRequest(() => {
      asked += 1;

      return answers[asked - 1]!.promise;
    });

    const first = request.current.run();
    const second = request.current.run();
    answers[0]!.resolve(ok(appState({ name: 'first' })));
    expect((await first)?.data.name).toBe('first');
    expect(request.current.loading).toBe(true);
    answers[1]!.resolve(ok(appState({ name: 'second' })));
    expect((await second)?.data.name).toBe('second');
    await waitFor(() => expect(request.current.loading).toBe(false));
  });

  it('any other error is not taken for no answer: it is a bug and goes on', async () => {
    const { result } = renderHook(() => useRequest(async () => {
      throw new RangeError('a bug');
    }));

    await expect(result.current.run()).rejects.toThrow('a bug');
    await waitFor(() => expect(result.current.loading).toBe(false));
  });
});
