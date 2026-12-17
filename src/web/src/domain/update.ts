export enum UpdateStatus {
  None = 'none',
  Available = 'available',
  Downloading = 'downloading',
  Installing = 'installing',
  Ready = 'ready',
  Failed = 'failed',
}

export enum UpdateObstacle {
  Source = 'source',
  Translocated = 'translocated',
  ReadOnly = 'read_only',
  NoBuild = 'no_build',
  NotAlone = 'not_alone',
  InTheWay = 'in_the_way',
  OtherCopy = 'other_copy',
}

export enum UpdateProblem {
  Unreachable = 'unreachable',
  NoDigest = 'no_digest',
  Mismatch = 'mismatch',
  Install = 'install',
  NotReplaced = 'not_replaced',
}
