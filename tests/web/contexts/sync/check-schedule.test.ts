import { describe, expect, it } from 'vitest';

import CheckSchedule, { CheckMoment } from '@contexts/sync/check-schedule';

const MINUTE = 60_000;

class FakeClock {
  now = 1_000_000;

  pass(ms: number): number {
    this.now += ms;

    return this.now;
  }
}

const schedule = new CheckSchedule();

const due = (
  moment: CheckMoment,
  now: number,
  last: number | null,
  more: { visible?: boolean; busy?: boolean } = {},
): boolean => schedule.due({
  moment, now, last, visible: more.visible ?? true, busy: more.busy ?? false,
});

describe('check-schedule', () => {
  it('the book is checked every 5 minutes, one named constant', () => {
    expect(CheckSchedule.INTERVAL).toBe(5 * MINUTE);
    expect(CheckSchedule.STALE_ON_RETURN).toBe(MINUTE);
    const clock = new FakeClock();
    const last = clock.now;
    expect(schedule.nextDelay(clock.now, last)).toBe(5 * MINUTE);
    clock.pass(4 * MINUTE);
    expect(due(CheckMoment.Tick, clock.now, last)).toBe(false);
    expect(schedule.nextDelay(clock.now, last)).toBe(MINUTE);
    clock.pass(MINUTE);
    expect(due(CheckMoment.Tick, clock.now, last)).toBe(true);
  });

  it('never checked: due at once', () => {
    expect(due(CheckMoment.Tick, 5, null)).toBe(true);
    expect(schedule.nextDelay(5, null)).toBe(0);
  });

  it('not while an action runs or a dialog is open: skipped, and tried again a whole interval later', () => {
    const clock = new FakeClock();
    const last = clock.now;
    clock.pass(5 * MINUTE);
    expect(due(CheckMoment.Tick, clock.now, last, { visible: true, busy: true })).toBe(false);
    expect(schedule.nextDelay(clock.now, last)).toBe(5 * MINUTE);
  });

  it('not while the window is hidden; on coming back, only when the last check is over a minute old', () => {
    const clock = new FakeClock();
    const last = clock.now;
    clock.pass(6 * MINUTE);
    expect(due(CheckMoment.Tick, clock.now, last, { visible: false, busy: false })).toBe(false);
    expect(due(CheckMoment.Return, clock.now, last)).toBe(true);
    const recent = clock.now;
    clock.pass(30_000);
    expect(due(CheckMoment.Return, clock.now, recent)).toBe(false);
    clock.pass(30_000);
    expect(due(CheckMoment.Return, clock.now, recent)).toBe(true);
    expect(due(CheckMoment.Return, clock.now, recent, { visible: true, busy: true })).toBe(false);
  });

  it('a clock that went back (the system time changed) checks at the next tick, not in hours', () => {
    const clock = new FakeClock();
    const last = clock.now;
    clock.pass(-3 * MINUTE);
    expect(schedule.nextDelay(clock.now, last)).toBe(5 * MINUTE);
  });

  it('the intervals can be given (shorter ones for a test)', () => {
    const quick = new CheckSchedule(1000, 200);
    expect(quick.nextDelay(0, 0)).toBe(1000);

    expect(quick.due({
      moment: CheckMoment.Return, now: 250, last: 0, visible: true, busy: false,
    })).toBe(true);
  });
});
