import { describe, expect, it } from 'vitest';
import { HistoryItem } from '@domain/history';
import { Review } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import hiddenDiffs from '@models/history/hidden-diffs';
import { linked } from '../../support/sync-views';

const RECORD = { item: HistoryItem.Record, id: 'r1' };

const reviewed = (own: boolean, state: string, signedIn = false): SyncView => linked({
  signedIn,
  review: { records: { r1: { state, own, author: null } }, parts: {}, description: null },
});

describe('when an entry comes without what it changed', () => {
  it('an own rejected record asked for while signed out has its changes hidden', () => {
    expect(hiddenDiffs(reviewed(true, Review.Rejected), RECORD)).toBe(true);
  });

  it('signed in, an own rejected record has its changes', () => {
    expect(hiddenDiffs(reviewed(true, Review.Rejected, true), RECORD)).toBe(false);
  });

  it('another\'s rejected record has nothing hidden to sign in for', () => {
    expect(hiddenDiffs(reviewed(false, Review.Rejected), RECORD)).toBe(false);
  });

  it('an own record not rejected has nothing hidden', () => {
    expect(hiddenDiffs(reviewed(true, Review.Waiting), RECORD)).toBe(false);
  });

  it('a part\'s status or the description has nothing hidden', () => {
    expect(hiddenDiffs(reviewed(true, Review.Rejected), { item: HistoryItem.Status, id: 'r1' })).toBe(false);
  });

  it('with no view nothing is hidden', () => {
    expect(hiddenDiffs(null, RECORD)).toBe(false);
  });
});
