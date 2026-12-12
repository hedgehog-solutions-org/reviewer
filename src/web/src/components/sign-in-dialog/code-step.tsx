import { useSignInForm } from '@contexts/sign-in/sign-in-form';
import { SignInField } from '@models/sign-in-model';
import { useTranslator } from '@i18n/provider';
import { ConsentBlock, NameBlock } from './first-sign-in';
import { RulesBlock } from './rules-block';
import PLAIN_TEXT from '../plain-text';
import Spinner from '../spinner';
import useFocusRequest from './use-focus-request';

const CodeStep = () => {
  const i18n = useTranslator();
  const form = useSignInForm();
  const field = useFocusRequest(SignInField.Code);

  return (
    <div className="sign-in__step sign-in__step--code">
      <p className="sign-in__hint">{i18n.t('signInCodeSent')}</p>
      <label className="sign-in__label" htmlFor="sign-in-code">
        <span className="sign-in__caption">{i18n.t('signInCode')}</span>
        <input
          ref={field}
          id="sign-in-code"
          className="sign-in__input sign-in__input--code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          {...PLAIN_TEXT}
          value={form.code}
          onInput={(event) => form.setCode(event.currentTarget.value)}
        />
      </label>
      <div className="sign-in__links">
        <button type="button" className="sign-in__new-code" disabled={form.busy} onClick={form.sendCode}>
          {form.busy && !form.submitting && <Spinner inline />}
          {i18n.t('signInNewCode')}
        </button>
        <button type="button" className="sign-in__new-code sign-in__other-address" disabled={form.busy} onClick={form.otherAddress}>
          {i18n.t('signInOtherAddress')}
        </button>
      </div>
      {form.hasRules && <RulesBlock />}
      {form.asksName && <NameBlock />}
      {form.asksConsent && <ConsentBlock />}
    </div>
  );
};

export default CodeStep;
