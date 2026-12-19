import {
  useRef, useState,
} from 'preact/hooks';
import type { Answer } from '@api/answer';
import type { RepositoryRef, SignInRequest } from '@typings/repository';
import { SignInNeed } from '@domain/sync';
import useAliveRef from '@hooks/use-alive-ref';
import rulesUrl from '@domain/rules-url';
import { useTranslator } from '@i18n/provider';
import {
  type FocusRequest, SignInField, SignInStep, checkSignIn, signInRequest,
} from '@models/sign-in-model';
import { useApp } from '../app';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import type { SignInForm } from '../types/sign-in-form';
import signInRefusal from './sign-in-refusal';
import useShowRepositoryAddress from './use-show-repository-address';

const useSignInQuestion = (
  repository: RepositoryRef,
  finish: (signedIn: boolean) => void,
): SignInForm => {
  const { account } = useServices();
  const i18n = useTranslator();

  const codeRequest = useRequest((address: string, email: string) => (
    account.requestCode(address, email)
  ));

  const signInRequestCall = useRequest((request: SignInRequest) => account.signIn(request));
  const { state, openExternal } = useApp();
  const { identity } = state;
  const showAddress = useShowRepositoryAddress(repository.address);
  const [step, setStep] = useState(SignInStep.Email);
  const [error, setError] = useState('');
  // WHY: what the person said of themselves in the settings is typed for them, and can be changed.
  const [email, setEmail] = useState(identity.email);
  const [code, setCode] = useState('');
  const [name, setName] = useState(identity.name);
  const [rules, setRules] = useState(false);
  const [first, setFirst] = useState(false);
  const [focus, setFocus] = useState<FocusRequest>({ field: SignInField.Email, tick: 0 });
  const inFlightRef = useRef(false);
  const aliveRef = useAliveRef();

  // WHY: unmounting comes a render after answering, and nothing may answer in between.
  const end = (signedIn: boolean) => {
    if (!aliveRef.current) {
      return;
    }

    aliveRef.current = false;
    finish(signedIn);
  };

  const busy = codeRequest.loading || signInRequestCall.loading;
  // WHY: the form's own button sends the code on the first step and signs in on the second.
  const submitting = step === SignInStep.Email ? codeRequest.loading : signInRequestCall.loading;

  const focusOn = (field: SignInField) => setFocus((was) => ({ field, tick: was.tick + 1 }));

  const attempt = async <T>(
    send: () => Promise<Answer<T> | null>,
    firstSignIn = false,
  ): Promise<Answer<T> | null> => {
    inFlightRef.current = true;
    setError('');

    try {
      const answer = await send();

      if (!aliveRef.current) {
        return null;
      }

      if (!answer) {
        setError(i18n.t('notRespondingShort'));
      } else if (!answer.ok && !(firstSignIn && answer.need)) {
        setError(signInRefusal(answer, i18n));
      }

      return answer;
    } finally {
      inFlightRef.current = false;
    }
  };

  const sendCode = async () => {
    if (inFlightRef.current) {
      return;
    }

    if (!email.trim()) {
      setStep(SignInStep.Email);
      setFirst(false);
      focusOn(SignInField.Email);

      return;
    }

    const answer = await attempt(() => codeRequest.run(repository.address, email.trim()));

    if (!answer?.ok) {
      return;
    }

    setCode('');
    setStep(SignInStep.Code);
    focusOn(SignInField.Code);
  };

  const signIn = async () => {
    const typed = {
      email, code, name, rules,
    };

    const problem = checkSignIn(typed, first);

    if (problem) {
      if (problem.complaint) {
        setError(i18n.t(problem.complaint));
      }

      focusOn(problem.field);

      return;
    }

    const answer = await attempt(
      () => signInRequestCall.run(signInRequest(repository.address, typed, first)),
      true,
    );

    if (!answer) {
      return;
    }

    if (answer.ok) {
      end(true);
    } else if (answer.need === SignInNeed.Name) {
      setFirst(true);
      focusOn(SignInField.Name);
    }
  };

  const submit = () => {
    if (inFlightRef.current) {
      return;
    }

    (step === SignInStep.Email ? sendCode() : signIn()).catch(reportBug);
  };

  const otherAddress = () => {
    if (inFlightRef.current) {
      return;
    }

    setCode('');
    setError('');
    setRules(false);
    setStep(SignInStep.Email);
    setFirst(false);
    focusOn(SignInField.Email);
  };

  const cancel = () => end(false);

  return {
    repository,
    showAddress,
    step,
    busy,
    submitting,
    error,
    email,
    code,
    name,
    rules,
    first,
    focus,
    setEmail,
    setCode,
    setName,
    setRules,
    openRules: () => openExternal(rulesUrl(repository.address)),
    submit,
    sendCode: () => {
      sendCode().catch(reportBug);
    },
    otherAddress,
    cancel,
  };
};

export default useSignInQuestion;
