import { describe, expect, it } from 'vitest';
import {
  UpdateObstacle, UpdateProblem, UpdateStatus,
} from '@domain/update';
import { Translator } from '@i18n/translator';
import UpdateModel from '@models/update/update-model';
import { noUpdateState, updateState } from '../../support/update-states';
import { t } from '../../support/words';

const english = new Translator();

describe('UpdateModel', () => {
  it('offers a newer release by itself unless it was skipped', () => {
    expect(UpdateModel.offered(updateState())).toBe(true);
    expect(UpdateModel.offered(updateState({ skipped: true }))).toBe(false);
    expect(UpdateModel.offered(noUpdateState())).toBe(false);
  });

  it('offers an update that was not put in place last time, with what happened', () => {
    const failed = updateState({ status: UpdateStatus.Failed, problem: UpdateProblem.NotReplaced });
    expect(UpdateModel.offered(failed)).toBe(true);
    expect(UpdateModel.problem(failed, english)).toBe(t('updateNotReplaced'));
  });

  it('a newer release is known, skipped or not, once the server names one', () => {
    expect(UpdateModel.newer(updateState({ skipped: true }))).toBe(true);
    expect(UpdateModel.newer(noUpdateState())).toBe(false);
    expect(UpdateModel.newer(null)).toBe(false);
  });

  it('says why this copy cannot update itself', () => {
    expect(UpdateModel.obstacle(updateState(), english)).toBeNull();
    expect(UpdateModel.obstacle(updateState({ obstacle: UpdateObstacle.Source }), english)).toBe(t('updateFromSource'));

    expect(UpdateModel.obstacle(updateState({ obstacle: UpdateObstacle.Translocated }), english))
      .toBe(t('updateTranslocated'));
  });

  it('says a problem only of an update that failed', () => {
    const offered = updateState({ problem: UpdateProblem.Mismatch });
    expect(UpdateModel.problem(offered, english)).toBeNull();
    const failed = updateState({ status: UpdateStatus.Failed, problem: UpdateProblem.Mismatch });
    expect(UpdateModel.problem(failed, english)).toBe(t('updateMismatch'));
  });

  it('is at work from the download until the new version is ready, and while it restarts', () => {
    const working = [UpdateStatus.Downloading, UpdateStatus.Installing, UpdateStatus.Ready]
      .map((status) => UpdateModel.working(updateState({ status }), false));

    expect(working).toEqual([true, true, false]);
    expect(UpdateModel.working(updateState({ status: UpdateStatus.Ready }), true)).toBe(true);
    expect(UpdateModel.working(updateState(), false)).toBe(false);
  });

  it('says the download in megabytes', () => {
    const state = updateState({ progress: { received: 12_340_000, total: 80_000_000 } });
    expect(UpdateModel.progress(state, english)).toBe(t('updateDownloading', { received: '12.3', total: '80.0' }));
  });
});
