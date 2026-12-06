import { useLayoutEffect, useRef } from 'preact/hooks';
import { useApp } from '@contexts/app';
import { Theme } from '@domain/app';
import Enums from '@domain/enums';
import { useTranslator } from '@i18n/provider';

const ThemeChoice = () => {
  const i18n = useTranslator();
  const { state, saveSettings } = useApp();
  const select = useRef<HTMLSelectElement>(null);

  useLayoutEffect(() => {
    select.current?.focus();
  }, []);

  const choose = (value: string) => {
    saveSettings({ theme: Enums.parse(Theme, value) ?? Theme.System });
  };

  return (
    <section className="settings__section settings__section--appearance">
      <h4 className="settings__heading">{i18n.t('settingsAppearance')}</h4>

      <label className="settings__field" htmlFor="settings-theme">
        <span className="settings__label">{i18n.t('theme')}</span>

        <select
          id="settings-theme"
          ref={select}
          className="settings__select settings__select--theme"
          value={state.theme}
          onChange={(event) => choose(event.currentTarget.value)}
        >
          <option value={Theme.System}>{i18n.t('themeSystem')}</option>
          <option value={Theme.Light}>{i18n.t('themeLight')}</option>
          <option value={Theme.Dark}>{i18n.t('themeDark')}</option>
        </select>
      </label>
    </section>
  );
};

export default ThemeChoice;
