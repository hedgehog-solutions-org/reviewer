import { useSignInForm } from '@contexts/sign-in/sign-in-form';
import { SignInField, SignInStep } from '@models/sign-in-model';
import { useTranslator } from '@i18n/provider';
import PLAIN_TEXT from '../plain-text';
import useFocusRequest from './use-focus-request';

const EmailStep = () => {
  const i18n = useTranslator();
  const form = useSignInForm();
  const field = useFocusRequest(SignInField.Email);
  const onCodeStep = form.step === SignInStep.Code;

  return (
    <div className="sign-in__step sign-in__step--email">
      <label className="sign-in__label" htmlFor="sign-in-email">
        <span className="sign-in__caption">{i18n.t('signInEmail')}</span>
        <input
          ref={field}
          id="sign-in-email"
          className="sign-in__input sign-in__input--email"
          type="email"
          autoComplete="email"
          {...PLAIN_TEXT}
          readOnly={onCodeStep}
          value={form.email}
          onInput={(event) => form.setEmail(event.currentTarget.value)}
        />
      </label>
      {!onCodeStep && <p className="sign-in__hint">{i18n.t('signInEmailHint')}</p>}
    </div>
  );
};

export default EmailStep;
