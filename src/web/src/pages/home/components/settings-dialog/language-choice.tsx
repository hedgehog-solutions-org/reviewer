import { useApp } from '@contexts/app';
import { Language } from '@i18n/dictionary';
import { useTranslator } from '@i18n/provider';

const LanguageChoice = () => {
  const i18n = useTranslator();
  const { saveSettings } = useApp();

  return (
    <section className="settings__section settings__section--language">
      <h4 className="settings__heading">{i18n.t('settingsLanguage')}</h4>

      <label className="settings__field" htmlFor="settings-language">
        <span className="settings__label">{i18n.t('settingsInterfaceLanguage')}</span>

        <select
          id="settings-language"
          className="settings__select settings__select--language"
          value={i18n.language}
          onChange={(event) => saveSettings({ language: event.currentTarget.value })}
        >
          <option value={Language.English}>English</option>
          <option value={Language.Ukrainian}>Українська</option>
        </select>
      </label>
    </section>
  );
};

export default LanguageChoice;
