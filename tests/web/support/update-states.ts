import { UpdateStatus } from '@domain/update';
import type { UpdateState } from '@typings/update';

export const RUNNING = '1.1.0';
export const NEWER = '1.2.0';
export const RELEASE_PAGE = 'https://github.com/hedgehog-solutions-org/reviewer/releases/tag/v1.2.0';
export const NOTES = '### Added\n\n- **Updates.** The app learns of a newer version\n  and installs it.\n';
export const MEGABYTES_80 = 80_000_000;

export const updateState = (more: Partial<UpdateState> = {}): UpdateState => ({
  running: RUNNING,
  status: UpdateStatus.Available,
  release: { version: NEWER, notes: NOTES, page: RELEASE_PAGE },
  skipped: false,
  obstacle: null,
  problem: null,
  progress: { received: 0, total: 0 },
  ...more,
});

export const noUpdateState = (): UpdateState => updateState({
  status: UpdateStatus.None, release: null,
});
