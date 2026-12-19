import { useState } from 'preact/hooks';
import PLAIN_TEXT from '@components/plain-text';
import { useApp } from '@contexts/app';
import { useTranslator } from '@i18n/provider';

const NAME_MAX = 80;
const EMAIL_MAX = 254;
// WHY: only what no address can be is held back; whether it is one, a repository says at sign-in.
const EMAIL = /^\S+@\S+$/;

const IdentityFields = () => {
  const i18n = useTranslator();
  const { state, saveSettings } = useApp();
  const [name, setName] = useState(state.identity.name);
  const [email, setEmail] = useState(state.identity.email);
  const wrongEmail = email.trim() !== '' && !EMAIL.test(email.trim());

  const save = () => {
    const typed = { name: name.trim(), email: email.trim() };
    const { identity } = state;

    if (wrongEmail || (typed.name === identity.name && typed.email === identity.email)) {
      return;
    }

    saveSettings({ identity: typed });
  };

  return (
    <section className="settings__section settings__section--identity identity">
      <h4 className="settings__heading">{i18n.t('settingsIdentity')}</h4>

      <div className="identity__fields">
        <label className="identity__field" htmlFor="settings-name">
          <span className="identity__label">{i18n.t('settingsName')}</span>

          <input
            id="settings-name"
            className="identity__input identity__input--name"
            type="text"
            autoComplete="off"
            maxLength={NAME_MAX}
            value={name}
            onInput={(event) => setName(event.currentTarget.value)}
            onBlur={save}
          />
        </label>

        <label className="identity__field" htmlFor="settings-email">
          <span className="identity__label">{i18n.t('settingsEmail')}</span>

          <input
            id="settings-email"
            className="identity__input identity__input--email"
            type="email"
            autoComplete="off"
            {...PLAIN_TEXT}
            maxLength={EMAIL_MAX}
            aria-invalid={wrongEmail}
            value={email}
            onInput={(event) => setEmail(event.currentTarget.value)}
            onBlur={save}
          />
        </label>
      </div>

      <p className={wrongEmail ? 'identity__hint identity__hint--error' : 'identity__hint'}>
        {i18n.t(wrongEmail ? 'detailsAuthorEmail' : 'settingsIdentityHint')}
      </p>
    </section>
  );
};

export default IdentityFields;
