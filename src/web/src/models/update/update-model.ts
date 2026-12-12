import { UpdateObstacle, UpdateProblem, UpdateStatus } from '@domain/update';
import type { Translator } from '@i18n/translator';
import type { UpdateState } from '@typings/update';

const OBSTACLE_WORDS: Readonly<Record<UpdateObstacle, string>> = {
  [UpdateObstacle.Source]: 'updateFromSource',
  [UpdateObstacle.Translocated]: 'updateTranslocated',
  [UpdateObstacle.ReadOnly]: 'updateReadOnly',
  [UpdateObstacle.NoBuild]: 'updateNoBuild',
  [UpdateObstacle.NotAlone]: 'updateNotAlone',
  [UpdateObstacle.InTheWay]: 'updateInTheWay',
  [UpdateObstacle.OtherCopy]: 'updateOtherCopy',
};

const PROBLEM_WORDS: Readonly<Record<UpdateProblem, string>> = {
  [UpdateProblem.Unreachable]: 'updateUnreachable',
  [UpdateProblem.NoDigest]: 'updateNoDigest',
  [UpdateProblem.Mismatch]: 'updateMismatch',
  [UpdateProblem.Install]: 'updateInstallFailed',
  [UpdateProblem.NotReplaced]: 'updateNotReplaced',
};

const MEGABYTE = 1_000_000;

const UpdateModel = {
  // WHY: the offer comes once a run by itself; a skipped version only through the home foot.
  offered: (state: UpdateState): boolean => state.release !== null && !state.skipped
    && (state.status === UpdateStatus.Available || state.status === UpdateStatus.Failed),

  newer: (state: UpdateState | null): boolean => state?.release != null,

  working: (state: UpdateState | null, restarting: boolean): boolean => (
    state?.status === UpdateStatus.Downloading || state?.status === UpdateStatus.Installing
    || (state?.status === UpdateStatus.Ready && restarting)
  ),

  obstacle: (state: UpdateState, i18n: Translator): string | null => (
    state.obstacle ? i18n.t(OBSTACLE_WORDS[state.obstacle]) : null
  ),

  problem: (state: UpdateState, i18n: Translator): string | null => (
    state.status === UpdateStatus.Failed && state.problem
      ? i18n.t(PROBLEM_WORDS[state.problem])
      : null
  ),

  progress: (state: UpdateState, i18n: Translator): string => i18n.t('updateDownloading', {
    received: (state.progress.received / MEGABYTE).toFixed(1),
    total: (state.progress.total / MEGABYTE).toFixed(1),
  }),
};

export default UpdateModel;
