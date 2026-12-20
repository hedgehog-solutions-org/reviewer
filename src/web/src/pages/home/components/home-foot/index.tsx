import { useState } from 'preact/hooks';
import { useApp } from '@contexts/app';
import { useUpdate } from '@contexts/update';
import GearIcon from '@components/icons/gear';
import GitHubIcon from '@components/icons/github';
import RepositoryMessagesBell from '@components/repository-messages-bell';
import GITHUB_URL from '@domain/github-url';
import { useTranslator } from '@i18n/provider';
import { labelTip, tip } from '@components/tooltip/tip';
import SettingsDialog from '../settings-dialog';

const HomeFoot = () => {
  const i18n = useTranslator();
  const { state, openExternal } = useApp();
  const update = useUpdate();
  const newer = update.newer ? update.state?.release?.version : undefined;
  const [settingsShown, setSettingsShown] = useState(false);

  return (
    <footer className="welcome__foot home-foot">
      <span className="home-foot__version">
        {i18n.t('version', { version: state.version, spec: state.spec })}
      </span>

      {newer && (
        <button
          className="home-foot__update"
          type="button"
          {...tip(i18n.t('updateOpenTitle'))}
          onClick={(event) => {
            // WHY: Safari does not focus a clicked button; the dialog gives the focus back to it.
            event.currentTarget.focus();
            update.open();
          }}
        >
          {i18n.t('updateNewer', { version: newer })}
        </button>
      )}

      <span className="home-foot__gap" />

      <RepositoryMessagesBell className="home-foot__bell" />

      <button
        className="home-foot__github"
        type="button"
        {...labelTip(i18n.t('githubOpenTitle'))}
        onClick={() => openExternal(GITHUB_URL)}
      >
        <GitHubIcon className="home-foot__icon" />
      </button>

      <button
        className="home-foot__settings"
        type="button"
        {...tip(i18n.t('settingsOpenTitle'))}
        onClick={(event) => {
          // WHY: Safari does not focus a clicked button, and the dialog hands the focus back to it.
          event.currentTarget.focus();
          setSettingsShown(true);
        }}
      >
        <GearIcon className="home-foot__icon" />
        <span>{i18n.t('settings')}</span>
      </button>

      {settingsShown && <SettingsDialog onClose={() => setSettingsShown(false)} />}
    </footer>
  );
};

export default HomeFoot;
