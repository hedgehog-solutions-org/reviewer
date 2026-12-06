import Dialog from '@components/dialog';
import { RepositoriesProvider, useRepositories } from '@contexts/repositories';
import { useTranslator } from '@i18n/provider';
import RepositoriesPanel from '../repositories-panel';
import LanguageChoice from './language-choice';
import ThemeChoice from './theme-choice';

interface Props {
  onClose(): void;
}

const Settings = ({ onClose }: Props) => {
  const i18n = useTranslator();
  const { busy } = useRepositories();

  return (
    <Dialog title={i18n.t('settings')} className="settings" boxClassName="settings__box" mayCancel={!busy} onCancel={onClose}>
      <div className="settings__body">
        <ThemeChoice />
        <LanguageChoice />
        <RepositoriesPanel />
      </div>

      <div className="dialog__buttons settings__buttons">
        <button className="dialog__button settings__close" type="button" disabled={busy} onClick={onClose}>
          {i18n.t('close')}
        </button>
      </div>
    </Dialog>
  );
};

const SettingsDialog = ({ onClose }: Props) => (
  <RepositoriesProvider><Settings onClose={onClose} /></RepositoriesProvider>
);

export default SettingsDialog;
