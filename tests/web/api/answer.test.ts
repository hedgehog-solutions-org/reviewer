import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { RefusalCode, SignInNeed } from '@domain/sync';
import { UnusableReason } from '@domain/book';
import { Answer } from '@api/answer';
import MalformedAnswer from '@api/malformed-answer';
import { openEnum, shape } from '@api/schema';

const book = shape({ id: z.string(), kind: openEnum(UnusableReason) });

describe('Answer.parse', () => {
  it('a 200 answer that fits the schema is ok and carries the data', () => {
    const answer = Answer.parse({ status: 200, payload: { id: 'a', kind: 'ids' } }, book);
    expect(answer.ok).toBe(true);
    expect(answer.data).toEqual({ id: 'a', kind: 'ids' });
    expect(answer.refusal).toBeNull();
  });

  it('a 409 answer is a conflict and carries its refusal', () => {
    const answer = Answer.parse({ status: 409, payload: { error: 'stale' } }, book);
    expect(answer.conflict).toBe(true);
    expect(answer.ok).toBe(false);
    expect(answer.refusal).toEqual({ error: 'stale' });
  });

  it('a 422 answer with a code the page reacts to exposes that code', () => {
    const payload = { code: 'sign_in_needed', need: 'consent' };
    const answer = Answer.parse({ status: 422, payload }, book);
    expect(answer.code).toBe(RefusalCode.SignInNeeded);
    expect(answer.need).toBe(SignInNeed.Consent);
  });

  it('a refusal with a code this version does not know is still an answer', () => {
    const payload = { code: 'from_the_future', need: 'blood_sample' };
    const answer = Answer.parse({ status: 422, payload }, book);
    expect(answer.refusal?.code).toBe('from_the_future');
    expect(answer.code).toBeUndefined();
    expect(answer.need).toBeUndefined();
  });

  it('unknown keys in an answer are ignored, not refused', () => {
    const ok = Answer.parse({ status: 200, payload: { id: 'a', kind: 'ids', extra: 1 } }, book);
    expect(ok.data).toEqual({ id: 'a', kind: 'ids' });
    const refused = Answer.parse({ status: 422, payload: { code: 'behind', newer: true } }, book);
    expect(refused.refusal).toEqual({ code: 'behind' });
    expect(refused.code).toBe(RefusalCode.Behind);
  });

  it('a value of an open enum this version does not know is kept as it came', () => {
    const ok = Answer.parse({ status: 200, payload: { id: 'a', kind: 'brand_new' } }, book);
    expect(ok.data.kind).toBe('brand_new');
    const payload = { unusable: 'brand_new' };
    const refused = Answer.parse({ status: 422, payload }, book);
    expect(refused.refusal?.unusable).toBe('brand_new');
  });

  it('a 200 answer that does not fit its schema is malformed', () => {
    expect(() => Answer.parse({ status: 200, payload: { id: 1 } }, book)).toThrow(MalformedAnswer);
  });

  it('a refusal that does not fit the refusal schema is malformed', () => {
    const raw = { status: 422, payload: { code: 5 } };
    expect(() => Answer.parse(raw, book)).toThrow(MalformedAnswer);
  });

  it('a 200 answer with no JSON body is malformed', () => {
    expect(() => Answer.parse({ status: 200, payload: null }, book)).toThrow(MalformedAnswer);
  });

  it('a refusal that is not JSON has no payload and no refusal', () => {
    const answer = Answer.parse({ status: 500, payload: null }, book);
    expect(answer.ok).toBe(false);
    expect(answer.refusal).toBeNull();
    expect(answer.code).toBeUndefined();
  });

  it('candidates that are not books with a text id are left out', () => {
    const books = [{ id: 'a' }, null, { id: 3 }, 'x', { id: 'b' }];
    const answer = Answer.parse({ status: 409, payload: { code: 'unknown_publication', books } }, book);
    expect(answer.refusal?.books?.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('a refusal carries nested parts it does not understand without failing', () => {
    const payload = { books: [{ unknown: true }], pulledFirst: 'odd' };
    const answer = Answer.parse({ status: 409, payload }, book);
    expect(answer.conflict).toBe(true);
  });
});
