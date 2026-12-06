import type { Answer } from '@api/answer';
import type { SyncView } from '@typings/sync';

class SyncPauses {
  private static readonly MINUTE = 60000;

  private static readonly SECONDS = 60;

  static askable(view: SyncView): boolean {
    return view.repository !== null && view.bookRemoved === null && !view.rebaseNeedsSignIn;
  }

  static waitOf(answer: Answer<unknown>): number | null {
    const seconds = answer.refusal?.details?.retryAfter;

    return typeof seconds === 'number' && seconds > 0 ? Math.ceil(seconds / SyncPauses.SECONDS) : null;
  }

  private until: number | null = null;

  private shut = false;

  private reopens: number | null = null;

  constructor(private readonly now: () => number = Date.now) {}

  get closed(): boolean {
    return this.shut;
  }

  view(view: SyncView): SyncView {
    const now = this.now();

    if (view.throttled) {
      this.until = now + view.throttled.minutes * SyncPauses.MINUTE;

      return view;
    }

    if (this.until === null || now >= this.until) {
      this.until = null;

      return view;
    }

    return { ...view, throttled: { minutes: Math.ceil((this.until - now) / SyncPauses.MINUTE) } };
  }

  get closedMinutes(): number | null {
    if (!this.shut || this.reopens === null) {
      return null;
    }

    const left = this.reopens - this.now();

    return left > 0 ? Math.ceil(left / SyncPauses.MINUTE) : null;
  }

  close(minutes: number | null = null): void {
    this.shut = true;
    const given = minutes !== null && minutes > 0;
    this.reopens = given ? this.now() + minutes * SyncPauses.MINUTE : null;
  }

  answered(): void {
    this.shut = false;
    this.reopens = null;
  }

  clear(): void {
    this.until = null;
    this.shut = false;
    this.reopens = null;
  }
}

export default SyncPauses;
