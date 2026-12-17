import type { UpdateObstacle, UpdateProblem, UpdateStatus } from '@domain/update';

export interface Release {
  readonly version: string;
  readonly notes: string;
  readonly page: string;
}

export interface UpdateProgress {
  readonly received: number;
  readonly total: number;
}

export interface UpdateState {
  readonly running: string;
  readonly status: UpdateStatus;
  readonly release: Release | null;
  readonly skipped: boolean;
  readonly obstacle: UpdateObstacle | null;
  readonly problem: UpdateProblem | null;
  readonly progress: UpdateProgress;
}
