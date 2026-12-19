import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import Dialog from '@components/dialog';
import { RepositoriesProvider, useRepositories } from '@contexts/repositories';
import { useTranslator } from '@i18n/provider';
import RepositoriesPanel from '../repositories-panel';
import IdentityFields from './identity-fields';
import LanguageChoice from './language-choice';
import ThemeChoice from './theme-choice';

export enum SettingsSection {
  General = 'general',
  Collaboration = 'collaboration',
}

const SECTIONS: readonly { section: SettingsSection; label: string }[] = [
  { section: SettingsSection.General, label: 'settingsGeneral' },
  { section: SettingsSection.Collaboration, label: 'settingsCollaboration' },
];

interface Props {
  onClose(): void;
}

const Settings = ({ onClose }: Props) => {
  const i18n = useTranslator();
  const { busy } = useRepositories();
  const [shown, setShown] = useState(SettingsSection.General);
  const firstRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    firstRef.current?.focus();
  }, []);

  return (
    <Dialog
      title={i18n.t('settings')}
      className="settings"
      boxClassName="settings__box"
      titleClassName="settings__title"
      mayCancel={!busy}
      onCancel={onClose}
    >
      <div className="settings__sections" role="tablist" aria-orientation="vertical">
        {SECTIONS.map(({ section, label }, index) => (
          <button
            key={section}
            ref={index === 0 ? firstRef : null}
            id={`settings-tab-${section}`}
            className={`settings__tab settings__tab--${section}`}
            type="button"
            role="tab"
            aria-selected={section === shown}
            aria-controls="settings-pane"
            onClick={() => setShown(section)}
          >
            {i18n.t(label)}
          </button>
        ))}
      </div>

      <div
        id="settings-pane"
        className={`settings__body settings__body--${shown}`}
        role="tabpanel"
        aria-labelledby={`settings-tab-${shown}`}
      >
        {shown === SettingsSection.General ? (
          <>
            <ThemeChoice />
            <LanguageChoice />
          </>
        ) : (
          <>
            <IdentityFields />
            <RepositoriesPanel />
          </>
        )}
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
