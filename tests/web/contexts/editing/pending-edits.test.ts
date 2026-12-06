import { describe, expect, it } from 'vitest';

import EditGuard, { GuardOutcome } from '@contexts/editing/edit-guard';
import PendingEdits from '@contexts/editing/pending-edits';
import type { SaveResult } from '@contexts/editing/save-result';

class Value {
  focused = false;

  constructor(public text: string, public saved: string) {}

  get changed(): boolean {
    return this.text !== this.saved;
  }

  take(): void {
    this.saved = this.text;
  }

  putBack(): void {
    this.text = this.saved;
  }

  focus(): void {
    this.focused = true;
  }
}

const target = (action: boolean) => ({
  closest: (selector: string): object | null => (
    action && selector === PendingEdits.ACTION_AREAS ? {} : null),
});

const lock = { hold: (): void => {}, release: (): void => {} };

const scene = (values: Value[], accept: boolean) => {
  const saves: string[] = [];
  const restored: Value[] = [];
  let actions = 0;

  const blurSave = async (value: Value): Promise<void> => {
    saves.push(`blur ${value.text}`);

    if (accept) {
      value.take();
    } else {
      value.putBack();
    }
  };

  const guardedSave = async (value: Value): Promise<SaveResult> => {
    saves.push(`guard ${value.text}`);

    if (!value.changed) {
      return { ok: true };
    }

    if (!accept) {
      return { ok: false, reason: 'No permission.' };
    }

    value.take();

    return { ok: true };
  };

  const pull = (): Promise<{ outcome: GuardOutcome }> => {
    const guard = new EditGuard(() => PendingEdits.saveAll(
      PendingEdits.pending(values),
      guardedSave,
      (value) => {
        restored.push(value);
        value.focus();
      },
    ), lock);

    return guard.run(async () => {
      actions += 1;
    });
  };

  return {
    saves, restored, blurSave, pull, actions: () => actions,
  };
};

const typed = (): Value => {
  const value = new Value('Іван Петрович', 'Іван');
  value.focused = true;

  return value;
};

describe('pending-edits', () => {
  it('leaving a value for an action control does not save it: the action does', () => {
    expect(PendingEdits.savesOnLeaving(target(true))).toBe(false);
    expect(PendingEdits.savesOnLeaving(target(false))).toBe(true);
    expect(PendingEdits.savesOnLeaving(null)).toBe(true);
  });

  it('Tab to Pull, the save refused: no pull, the text kept and the focus back in it', async () => {
    const value = typed();
    const run = scene([value], false);
    expect(PendingEdits.savesOnLeaving(target(true))).toBe(false);
    value.focused = false;
    const result = await run.pull();
    expect(result.outcome).toBe(GuardOutcome.Refused);
    expect(run.actions()).toBe(0);
    expect(value.text).toBe('Іван Петрович');
    expect(run.restored).toEqual([value]);
    expect(value.focused).toBe(true);
    expect(run.saves).toEqual(['guard Іван Петрович']);
  });

  it('Tab to Pull, the save taken: the pull runs once', async () => {
    const value = typed();
    value.focused = false;
    const run = scene([value], true);
    expect((await run.pull()).outcome).toBe(GuardOutcome.Done);
    expect(run.actions()).toBe(1);
    expect(value.saved).toBe('Іван Петрович');
    expect(run.restored).toEqual([]);
  });

  it('an action pressed with the mouse saves the value first, the value keeping the focus', async () => {
    const value = typed();
    const run = scene([value], true);
    expect((await run.pull()).outcome).toBe(GuardOutcome.Done);
    expect(run.actions()).toBe(1);
    expect(run.saves).toEqual(['guard Іван Петрович']);
  });

  it('Tab to the next value saves it, and an action then runs with nothing pending', async () => {
    const value = typed();
    const run = scene([value], false);
    expect(PendingEdits.savesOnLeaving(target(false))).toBe(true);
    value.focused = false;
    await run.blurSave(value);
    expect(value.changed).toBe(false);
    expect((await run.pull()).outcome).toBe(GuardOutcome.Done);
    expect(run.actions()).toBe(1);
  });

  it('a blur save still under way is waited for, and decides', async () => {
    const value = typed();
    value.focused = false;
    expect(PendingEdits.pending([value])).toEqual([value]);
    const refused = scene([value], false);
    expect((await refused.pull()).outcome).toBe(GuardOutcome.Refused);
    expect(refused.actions()).toBe(0);
  });

  it('pending: only values whose text is not saved, the focused one first', () => {
    const a = new Value('a', 'a');
    const b = new Value('b2', 'b');
    const c = new Value('c2', 'c');
    c.focused = true;
    expect(PendingEdits.pending([a, b, c])).toEqual([c, b]);
    expect(PendingEdits.pending([a])).toEqual([]);
  });

  it('the first refusal stops: the values after it are not saved', async () => {
    const b = new Value('b2', 'b');
    const c = new Value('c2', 'c');
    const saved: Value[] = [];

    const result = await PendingEdits.saveAll([b, c], async (value) => {
      saved.push(value);

      return { ok: false, reason: 'No.' };
    }, () => {});

    expect(result).toEqual({ ok: false, reason: 'No.' });
    expect(saved).toEqual([b]);
  });

  const leaving = (values: Value[], accept: boolean, discard: boolean) => {
    const saves: string[] = [];
    const asked: string[] = [];
    const discarded: Value[] = [];
    const restored: Value[] = [];

    const run = (): Promise<boolean> => PendingEdits.mayLeave(
      PendingEdits.pending(values),
      async (value) => {
        saves.push(value.text);

        if (!accept) {
          return { ok: false, reason: 'No permission.' };
        }

        value.take();

        return { ok: true };
      },
      (value) => {
        restored.push(value);
        value.focus();
      },
      async (reason) => {
        asked.push(reason);

        return discard;
      },
      (dropped) => {
        dropped.forEach((value) => {
          discarded.push(value);
          value.putBack();
        });
      },
    );

    return {
      run, saves, asked, discarded, restored,
    };
  };

  it('before a redraw: every pending value is saved, with or without the focus', async () => {
    const left = new Value('Петро', 'Пётр');
    const editing = typed();
    const same = new Value('Марія', 'Марія');
    expect(PendingEdits.pending([left, same, editing])).toEqual([editing, left]);
    const going = leaving([left, same, editing], true, false);
    expect(await going.run()).toBe(true);
    expect(going.saves).toEqual(['Іван Петрович', 'Петро']);
    expect(going.asked).toEqual([]);
    expect(left.changed).toBe(false);
    expect(editing.changed).toBe(false);
  });

  it('nothing pending: the redraw goes on, nothing is sent or asked', async () => {
    const going = leaving([new Value('a', 'a')], false, false);
    expect(await going.run()).toBe(true);
    expect(going.saves).toEqual([]);
    expect(going.asked).toEqual([]);
  });

  it('a refused save stops a book switch when the person goes back to the edit', async () => {
    const left = new Value('Петро', 'Пётр');
    const going = leaving([left], false, false);
    expect(await going.run()).toBe(false);
    expect(going.asked).toEqual(['No permission.']);
    expect(going.restored).toEqual([left]);
    expect(left.focused).toBe(true);
    expect(left.text).toBe('Петро');
    expect(going.discarded).toEqual([]);
  });

  it('a refused save, the edit discarded: the switch goes on, every unsaved value put back', async () => {
    const editing = typed();
    const left = new Value('Петро', 'Пётр');
    const going = leaving([left, editing], false, true);
    expect(await going.run()).toBe(true);
    expect(going.saves).toEqual(['Іван Петрович']);
    expect(going.discarded).toEqual([editing, left]);
    expect(editing.text).toBe('Іван');
    expect(left.text).toBe('Пётр');
  });

  it('a refusal on a later value discards from that value on: the ones saved before it stay saved', async () => {
    const first = new Value('a2', 'a');
    const second = new Value('b2', 'b');
    const third = new Value('c2', 'c');
    const discarded: Value[] = [];

    const left = await PendingEdits.mayLeave(
      [first, second, third],
      async (value) => {
        if (value === first) {
          value.take();

          return { ok: true };
        }

        return { ok: false, reason: 'No.' };
      },
      () => {},
      async () => true,
      (dropped) => discarded.push(...dropped),
    );

    expect(left).toBe(true);
    expect(discarded).toEqual([second, third]);
    expect(first.saved).toBe('a2');
  });
});
