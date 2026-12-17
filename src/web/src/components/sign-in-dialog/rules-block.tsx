import { tip } from '@components/tooltip/tip';
import { useSignInForm } from '@contexts/sign-in/sign-in-form';
import { SignInField } from '@models/sign-in-model';
import { useTranslator } from '@i18n/provider';
import useFocusRequest from './use-focus-request';

export const RulesLink = () => {
  const i18n = useTranslator();
  const form = useSignInForm();

  return (
    <button
      type="button"
      className="sign-in__rules-link"
      {...tip(i18n.t('repositoryRulesTitle'))}
      onClick={form.openRules}
    >
      {i18n.t('repositoryRules')}
    </button>
  );
};

export const RulesBlock = () => {
  const i18n = useTranslator();
  const form = useSignInForm();
  const field = useFocusRequest(SignInField.Rules);

  return (
    <div className="sign-in__rules">
      <label className="sign-in__consent" htmlFor="sign-in-rules">
        <input
          ref={field}
          id="sign-in-rules"
          className="sign-in__rules-checkbox"
          type="checkbox"
          name="rules"
          required
          checked={form.rules}
          onChange={(event) => form.setRules(event.currentTarget.checked)}
        />
        <span className="sign-in__consent-text">
          {i18n.t('signInRulesConfirm', { name: form.repository.name })}
        </span>
      </label>
      <RulesLink />
    </div>
  );
};
