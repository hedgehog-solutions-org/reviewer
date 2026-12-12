import Dialog from '@components/dialog';
import Spinner from '@components/spinner';
import { useUpdate } from '@contexts/update';
import { UpdateStatus } from '@domain/update';
import { useTranslator } from '@i18n/provider';
import UpdateModel from '@models/update/update-model';
import ReleaseNotes from './release-notes';
import UpdateButtons from './update-buttons';

const UpdateDialog = () => {
  const i18n = useTranslator();
  const { state, restarting, later } = useUpdate();
  const release = state?.release;

  if (!state || !release) {
    return null;
  }

  const working = UpdateModel.working(state, restarting);
  const said = UpdateModel.problem(state, i18n) ?? UpdateModel.obstacle(state, i18n);

  return (
    <Dialog
      title={i18n.t('updateTitle')}
      className="update"
      boxClassName="update__box"
      mayCancel={!working}
      busy={working}
      onCancel={later}
    >
      <p className="update__versions">
        {i18n.t('updateVersions', { version: release.version, running: state.running })}
      </p>

      <div className="update__notes">
        <ReleaseNotes markdown={release.notes} />
      </div>

      {state.status === UpdateStatus.Downloading && (
        <div className="update__wait">
          <progress
            className="update__progress"
            value={state.progress.received}
            max={state.progress.total || 1}
          />
          <span className="update__wait-words">{UpdateModel.progress(state, i18n)}</span>
        </div>
      )}

      {working && state.status !== UpdateStatus.Downloading && (
        <p className="update__wait">
          <Spinner inline />
          <span className="update__wait-words">
            {i18n.t(state.status === UpdateStatus.Ready ? 'updateRestarting' : 'updateInstalling')}
          </span>
        </p>
      )}

      {!working && state.status === UpdateStatus.Ready && (
        <p className="update__said">{i18n.t('updateReady')}</p>
      )}

      {!working && said && <p className="update__said">{said}</p>}

      <UpdateButtons />
    </Dialog>
  );
};

export default UpdateDialog;
