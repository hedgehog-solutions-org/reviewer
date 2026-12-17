import { describe, expect, it } from 'vitest';
import UpdateApi from '@api/update';
import MalformedAnswer from '@api/malformed-answer';
import { UpdateStatus } from '@domain/update';
import fakeHttp, { ok } from '../../support/fake-http';
import { NEWER, updateState } from '../../support/update-states';

const STATE = updateState();

describe('UpdateApi', () => {
  it('asks GET /api/update for the state', async () => {
    const http = fakeHttp({ 'GET /api/update': ok(STATE) });
    const answer = await new UpdateApi(http).get();
    expect(http.calls).toEqual([{ method: 'GET', path: '/api/update', body: undefined }]);
    expect(answer.data).toEqual(STATE);
  });

  it('asks POST /api/update/check for the latest release', async () => {
    const http = fakeHttp({ 'POST /api/update/check': ok(STATE) });
    const answer = await new UpdateApi(http).check();
    expect(http.calls).toEqual([{ method: 'POST', path: '/api/update/check', body: undefined }]);
    expect(answer.data.release?.version).toBe(NEWER);
  });

  it('asks POST /api/update/skip with the version', async () => {
    const http = fakeHttp({ 'POST /api/update/skip': ok(updateState({ skipped: true })) });
    const answer = await new UpdateApi(http).skip(NEWER);
    expect(http.calls).toEqual([{ method: 'POST', path: '/api/update/skip', body: { version: NEWER } }]);
    expect(answer.data.skipped).toBe(true);
  });

  it('asks POST /api/update/download and POST /api/update/cancel', async () => {
    const http = fakeHttp({
      'POST /api/update/download': ok(updateState({ status: UpdateStatus.Downloading })),
      'POST /api/update/cancel': ok(STATE),
    });

    const api = new UpdateApi(http);
    expect((await api.download()).data.status).toBe(UpdateStatus.Downloading);
    expect((await api.cancel()).data.status).toBe(UpdateStatus.Available);
    expect(http.calls.map((call) => call.path)).toEqual(['/api/update/download', '/api/update/cancel']);
  });

  it('a refusal is an answer that is not ok', async () => {
    const http = fakeHttp({ 'POST /api/update/download': { status: 409, payload: { error: 'there is no update to download' } } });
    expect((await new UpdateApi(http).download()).ok).toBe(false);
  });

  it('a state the page does not know is a malformed answer', async () => {
    const http = fakeHttp({ 'GET /api/update': ok({ ...STATE, status: 'exploded' }) });
    await expect(new UpdateApi(http).get()).rejects.toBeInstanceOf(MalformedAnswer);
  });
});
