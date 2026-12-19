import { tip } from '@components/tooltip/tip';
import { useSignInForm } from '@contexts/sign-in/sign-in-form';
import { SignInField } from '@models/sign-in-model';
import { useTranslator } from '@i18n/provider';
import useFocusRequest from './use-focus-request';

const RULES_PLACE = '{rules}';

// WHY: the sentence names the rules where its language puts them, and those words open them.
const Sentence = ({ text }: { text: string }) => {
  const i18n = useTranslator();
  const form = useSignInForm();
  const [before = '', after = ''] = text.split(RULES_PLACE);

  return (
    <>
      {before}
      <button
        type="button"
        className="sign-in__rules-link"
        {...tip(i18n.t('repositoryRulesTitle'))}
        onClick={form.openRules}
      >
        {i18n.t('signInRules')}
      </button>
      {after}
    </>
  );
};

const Agreement = () => {
  const i18n = useTranslator();
  const form = useSignInForm();
  const field = useFocusRequest(SignInField.Rules);

  if (!form.first) {
    return (
      <p className="sign-in__agreement">
        <Sentence text={i18n.t('signInAgreement')} />
      </p>
    );
  }

  return (
    <label className="sign-in__agreement sign-in__agreement--asked" htmlFor="sign-in-rules">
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
      <span className="sign-in__agreement-text">
        <Sentence text={i18n.t('signInAgreementAsked')} />
      </span>
    </label>
  );
};

export default Agreement;
