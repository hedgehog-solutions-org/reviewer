export enum CheckMoment {
  Tick = 'tick',
  Return = 'return',
}

export interface CheckQuestion {
  readonly moment: CheckMoment;
  readonly now: number;
  readonly last: number | null;
  readonly visible: boolean;
  readonly busy: boolean;
}

class CheckSchedule {
  static readonly INTERVAL = 5 * 60_000;

  static readonly STALE_ON_RETURN = 60_000;

  constructor(
    private readonly interval = CheckSchedule.INTERVAL,
    private readonly staleOnReturn = CheckSchedule.STALE_ON_RETURN,
  ) {}

  due(question: CheckQuestion): boolean {
    const {
      moment, now, last, visible, busy,
    } = question;

    if (!visible || busy) {
      return false;
    }

    if (last === null) {
      return true;
    }

    const elapsed = now - last;

    if (elapsed < 0) {
      return true;
    }

    return elapsed >= (moment === CheckMoment.Tick ? this.interval : this.staleOnReturn);
  }

  nextDelay(now: number, last: number | null): number {
    if (last === null) {
      return 0;
    }

    const left = last + this.interval - now;

    return left > 0 && left <= this.interval ? left : this.interval;
  }
}

export default CheckSchedule;
