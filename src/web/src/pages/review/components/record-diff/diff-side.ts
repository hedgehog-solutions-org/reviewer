export enum DiffSide {
  Before = 'before',
  After = 'after',
}

export interface DiffColumn {
  readonly title: string;
  readonly absent: boolean;
}
