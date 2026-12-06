import { useSignInForm } from '@contexts/sign-in/sign-in-form';
import { SignInField } from '@models/sign-in-model';
import { useTranslator } from '@i18n/provider';
import useFocusRequest from './use-focus-request';

export const NameBlock = () => {
  const i18n = useTranslator();
  const form = useSignInForm();
  const field = useFocusRequest(SignInField.Name);

  return (
    <div className="sign-in__first sign-in__first--name">
      <p className="sign-in__hint">{i18n.t('signInNeedName')}</p>
      <label className="sign-in__label" htmlFor="sign-in-name">
        <span className="sign-in__caption">{i18n.t('signInName')}</span>
        <input
          ref={field}
          id="sign-in-name"
          className="sign-in__input sign-in__input--name"
          type="text"
          autoComplete="nickname"
          maxLength={80}
          value={form.name}
          onInput={(event) => form.setName(event.currentTarget.value)}
        />
      </label>
    </div>
  );
};

export const ConsentBlock = () => {
  const i18n = useTranslator();
  const form = useSignInForm();
  const field = useFocusRequest(SignInField.Consent);

  return (
    <div className="sign-in__first sign-in__first--consent">
      <p className="sign-in__hint">{i18n.t('signInNeedConsent')}</p>
      <label className="sign-in__consent" htmlFor="sign-in-consent">
        <input
          ref={field}
          id="sign-in-consent"
          className="sign-in__checkbox"
          type="checkbox"
          checked={form.consent}
          onChange={(event) => form.setConsent(event.currentTarget.checked)}
        />
        <span className="sign-in__consent-text">{i18n.t('signInConsent')}</span>
      </label>
      <p className="sign-in__hint">{i18n.t('signInConsentHint')}</p>
    </div>
  );
};
