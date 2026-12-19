import { useSignInForm } from '@contexts/sign-in/sign-in-form';
import { SignInStep } from '@models/sign-in-model';
import { useTranslator } from '@i18n/provider';
import Dialog, { Box } from '../dialog';
import Spinner from '../spinner';
import Agreement from './agreement';
import CodeStep from './code-step';
import EmailStep from './email-step';
import NameBlock from './first-sign-in';

const SignInDialog = () => {
  const i18n = useTranslator();
  const form = useSignInForm();
  const onEmailStep = form.step === SignInStep.Email;

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    form.submit();
  };

  return (
    <Dialog
      title={i18n.t('signInTitle')}
      className="sign-in"
      as={Box.Form}
      boxClassName="sign-in__form"
      mayCancel={!form.busy}
      onCancel={form.cancel}
      onSubmit={submit}
      busy={form.busy}
    >
      <p className="sign-in__repository">
        <span className="sign-in__name">{form.repository.name}</span>
        {' '}
        {form.showAddress && <span className="sign-in__address">{form.repository.address}</span>}
      </p>
      <EmailStep />
      {!onEmailStep && <CodeStep />}
      {form.first && <NameBlock />}
      {form.error && <p className="sign-in__error">{form.error}</p>}
      <Agreement />
      <div className="dialog__buttons">
        <button type="button" className="dialog__button sign-in__cancel" disabled={form.busy} onClick={form.cancel}>
          {i18n.t('cancel')}
        </button>
        <button type="submit" className="dialog__button dialog__button--primary sign-in__submit" disabled={form.busy}>
          {form.submitting && <Spinner inline />}
          {i18n.t(onEmailStep ? 'signInSendCode' : 'signInSubmit')}
        </button>
      </div>
    </Dialog>
  );
};

export default SignInDialog;
