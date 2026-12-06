export enum ChangeMark {
  Rejected = 'rejected',
  Outdated = 'outdated',
  Conflict = 'conflict',
  Held = 'held',
  NotReviewed = 'not-reviewed',
  RecordRejected = 'record-rejected',
  Unknown = 'unknown',
  NotKnown = 'not-known',
  Sent = 'sent',
}

export enum ChangeTone {
  Notice = 'notice',
  Info = 'info',
  Error = 'error',
  Muted = 'muted',
  Conflict = 'conflict',
  Pending = 'pending',
}

class ChangeTones {
  private static readonly TONES: Readonly<Record<ChangeMark, ChangeTone>> = {
    [ChangeMark.Rejected]: ChangeTone.Error,
    [ChangeMark.Outdated]: ChangeTone.Muted,
    [ChangeMark.Conflict]: ChangeTone.Conflict,
    [ChangeMark.Held]: ChangeTone.Notice,
    [ChangeMark.NotReviewed]: ChangeTone.Pending,
    [ChangeMark.RecordRejected]: ChangeTone.Error,
    [ChangeMark.Unknown]: ChangeTone.Muted,
    [ChangeMark.NotKnown]: ChangeTone.Muted,
    [ChangeMark.Sent]: ChangeTone.Muted,
  };

  static of(mark: ChangeMark): ChangeTone {
    return ChangeTones.TONES[mark];
  }
}

export default ChangeTones;
