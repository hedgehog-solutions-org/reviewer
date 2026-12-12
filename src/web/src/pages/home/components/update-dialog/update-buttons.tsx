import { useUpdate } from '@contexts/update';
import { UpdateStatus } from '@domain/update';
import { useTranslator } from '@i18n/provider';

const UpdateButtons = () => {
  const i18n = useTranslator();

  const {
    state, later, skip, install, cancel, openPage,
  } = useUpdate();

  if (!state) {
    return null;
  }

  if (state.status === UpdateStatus.Downloading) {
    return (
      <div className="dialog__buttons update__buttons">
        <button className="dialog__button update__cancel" type="button" onClick={cancel}>
          {i18n.t('cancel')}
        </button>
      </div>
    );
  }

  if (state.status === UpdateStatus.Installing || state.status === UpdateStatus.Ready) {
    return null;
  }

  const failed = state.status === UpdateStatus.Failed;
  // WHY: where the app cannot replace itself, or failed to, the release's page is the way left.
  const byPage = failed || state.obstacle !== null;

  return (
    <div className="dialog__buttons update__buttons">
      {!failed && !state.skipped && (
        <button className="dialog__button update__skip" type="button" onClick={skip}>
          {i18n.t('updateSkip')}
        </button>
      )}

      <button className="dialog__button update__later" type="button" onClick={later}>
        {i18n.t(failed ? 'close' : 'updateLater')}
      </button>

      {byPage ? (
        <button className="dialog__button dialog__button--primary update__page" type="button" onClick={openPage}>
          {i18n.t('updatePage')}
        </button>
      ) : (
        <button className="dialog__button dialog__button--primary update__install" type="button" onClick={install}>
          {i18n.t('updateInstall')}
        </button>
      )}
    </div>
  );
};

export default UpdateButtons;
