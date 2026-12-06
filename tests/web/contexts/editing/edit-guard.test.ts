import { describe, expect, it } from 'vitest';

import EditGuard, { GuardOutcome } from '@contexts/editing/edit-guard';
import type { SaveResult } from '@contexts/editing/save-result';

class FakeLock {
  readonly calls: string[] = [];

  hold(): void {
    this.calls.push('hold');
  }

  release(): void {
    this.calls.push('release');
  }
}

const saved = (result: SaveResult) => (): Promise<SaveResult> => Promise.resolve(result);

describe('edit-guard', () => {
  it('an action runs once the value being edited is saved, the transcript held meanwhile', async () => {
    const lock = new FakeLock();
    const steps: string[] = [];

    const guard = new EditGuard(() => {
      steps.push(`save (${lock.calls.join()})`);

      return Promise.resolve({ ok: true });
    }, lock);

    const result = await guard.run(async () => {
      steps.push(`action (${lock.calls.join()})`);
    });

    expect(result.outcome).toBe(GuardOutcome.Done);
    expect(steps).toEqual(['save (hold)', 'action (hold)']);
    expect(lock.calls).toEqual(['hold', 'release']);
    expect(guard.busy).toBe(false);
  });

  it('a refused save stops the action, says why, and releases the transcript', async () => {
    const lock = new FakeLock();
    const guard = new EditGuard(saved({ ok: false, reason: 'The file was changed on disk.' }), lock);
    let ran = false;

    const result = await guard.run(async () => {
      ran = true;
    });

    expect(ran).toBe(false);
    expect(result.outcome).toBe(GuardOutcome.Refused);
    expect(result.reason).toBe('The file was changed on disk.');
    expect(lock.calls).toEqual(['hold', 'release']);
    expect(guard.busy).toBe(false);
  });

  it('an action that throws still releases the transcript, and the error goes on', async () => {
    const lock = new FakeLock();
    const guard = new EditGuard(saved({ ok: true }), lock);
    await expect(guard.run(() => Promise.reject(new Error('the server went away')))).rejects.toThrow(/went away/);
    expect(lock.calls).toEqual(['hold', 'release']);
    expect(guard.busy).toBe(false);
  });

  it('an error from the save also releases the transcript, and goes on', async () => {
    const lock = new FakeLock();
    const failing = new EditGuard(() => Promise.reject(new Error('no answer')), lock);
    await expect(failing.run(async () => {})).rejects.toThrow(/no answer/);
    expect(lock.calls).toEqual(['hold', 'release']);
    expect(failing.busy).toBe(false);
  });

  it('one action at a time: another asked meanwhile does not run', async () => {
    const lock = new FakeLock();
    const guard = new EditGuard(saved({ ok: true }), lock);
    let finish: () => void = () => {};

    const first = guard.run(() => new Promise<void>((resolve) => {
      finish = resolve;
    }));

    await Promise.resolve();
    expect(guard.busy).toBe(true);
    let second = false;

    const result = await guard.run(async () => {
      second = true;
    });

    expect(result.outcome).toBe(GuardOutcome.Busy);
    expect(second).toBe(false);
    finish();
    expect((await first).outcome).toBe(GuardOutcome.Done);
    expect(lock.calls).toEqual(['hold', 'release']);
  });
});
