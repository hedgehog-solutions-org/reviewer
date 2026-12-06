import { describe, expect, it } from 'vitest';

import SyncPauses from '@contexts/sync/sync-pauses';
import { linked } from '../../support/sync-views';

const MINUTE = 60000;

describe('sync-pauses', () => {
  it('“too many requests” is kept for its minutes over later views, counting down', () => {
    let now = 1000000;
    const pauses = new SyncPauses(() => now);
    expect(pauses.view(linked({ throttled: { minutes: 3 } })).throttled).toEqual({ minutes: 3 });
    now += MINUTE / 2;
    expect(pauses.view(linked()).throttled).toEqual({ minutes: 3 });
    now += MINUTE;
    expect(pauses.view(linked()).throttled).toEqual({ minutes: 2 });
    now += 2 * MINUTE;
    expect(pauses.view(linked()).throttled).toBe(null);
  });

  it('a newer answer of the repository says it again; another book forgets it', () => {
    let now = 0;
    const pauses = new SyncPauses(() => now);
    pauses.view(linked({ throttled: { minutes: 5 } }));
    expect(pauses.view(linked({ throttled: { minutes: 1 } })).throttled).toEqual({ minutes: 1 });
    now += 2 * MINUTE;
    expect(pauses.view(linked()).throttled).toBe(null);
    pauses.view(linked({ throttled: { minutes: 5 } }));
    pauses.clear();
    expect(pauses.view(linked()).throttled).toBe(null);
  });

  it('a repository closed for a while stays said until it answers again', () => {
    const pauses = new SyncPauses(() => 0);
    expect(pauses.closed).toBe(false);
    pauses.close();
    expect(pauses.closed).toBe(true);
    pauses.view(linked());
    expect(pauses.closed).toBe(true);
    pauses.answered();
    expect(pauses.closed).toBe(false);
    pauses.close();
    pauses.clear();
    expect(pauses.closed).toBe(false);
  });

  it('closed for a while with the wait the repository gave: counted down until it answers again', () => {
    let now = 0;
    const pauses = new SyncPauses(() => now);
    pauses.close(5);
    expect(pauses.closedMinutes).toBe(5);
    now += 2 * MINUTE + 1;
    expect(pauses.closedMinutes).toBe(3);
    now += 10 * MINUTE;
    expect(pauses.closed).toBe(true);
    expect(pauses.closedMinutes).toBe(null);
    pauses.close(null);
    expect(pauses.closedMinutes).toBe(null);
    pauses.answered();
    expect(pauses.closed).toBe(false);
  });
});
