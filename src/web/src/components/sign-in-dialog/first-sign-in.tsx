import { useSignInForm } from '@contexts/sign-in/sign-in-form';
import { SignInField } from '@models/sign-in-model';
import { useTranslator } from '@i18n/provider';
import useFocusRequest from './use-focus-request';

const NameBlock = () => {
  const i18n = useTranslator();
  const form = useSignInForm();
  const field = useFocusRequest(SignInField.Name);

  return (
    <div className="sign-in__step sign-in__step--name">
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
      <p className="sign-in__hint">{i18n.t('signInNeedName')}</p>
    </div>
  );
};

export default NameBlock;
