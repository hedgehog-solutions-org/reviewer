import { useState } from 'preact/hooks';
import { useApp } from '@contexts/app';
import Gear from '@components/icons/gear';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import SettingsDialog from '../settings-dialog';

const HomeFoot = () => {
  const i18n = useTranslator();
  const { state } = useApp();
  const [settingsShown, setSettingsShown] = useState(false);

  return (
    <footer className="welcome__foot home-foot">
      <span className="home-foot__version">
        {i18n.t('version', { version: state.version, spec: state.spec })}
      </span>

      <span className="home-foot__gap" />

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
        <Gear className="home-foot__icon" />
        <span>{i18n.t('settings')}</span>
      </button>

      {settingsShown && <SettingsDialog onClose={() => setSettingsShown(false)} />}
    </footer>
  );
};

export default HomeFoot;
