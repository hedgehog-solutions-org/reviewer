import type { SaveResult } from '@typings/save-result';

export interface EditLock {
  hold(): void;
  release(): void;
}

export enum GuardOutcome {
  Done = 'done',
  Refused = 'refused',
  Busy = 'busy',
}

export interface GuardResult {
  readonly outcome: GuardOutcome;
  readonly reason?: string;
}

class EditGuard {
  private running = false;

  constructor(
    private readonly save: () => Promise<SaveResult>,
    private readonly lock: EditLock,
  ) {}

  get busy(): boolean {
    return this.running;
  }

  async run(action: () => Promise<void>): Promise<GuardResult> {
    if (this.running) {
      return { outcome: GuardOutcome.Busy };
    }

    this.running = true;
    this.lock.hold();

    try {
      const saved = await this.save();

      if (!saved.ok) {
        return saved.reason === undefined
          ? { outcome: GuardOutcome.Refused }
          : { outcome: GuardOutcome.Refused, reason: saved.reason };
      }

      await action();

      return { outcome: GuardOutcome.Done };
    } finally {
      this.lock.release();
      this.running = false;
    }
  }
}

export default EditGuard;
