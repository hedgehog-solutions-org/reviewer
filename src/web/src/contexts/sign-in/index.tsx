import { type ComponentChildren, createContext } from 'preact';
import {
  useCallback, useContext, useMemo, useRef, useState,
} from 'preact/hooks';
import useAsk from '@hooks/use-ask';
import type { RepositoryRef } from '@typings/repository';
import { useRepositoryMessagesSeams } from '../repository-messages';
import reportBug from '../services/report-bug';

export { SignInFormContext } from './sign-in-form';
export { default as useSignInQuestion } from './use-sign-in-question';

export interface SignIn {
  ask(repository: RepositoryRef): Promise<boolean>;
}

export interface SignInAsked {
  readonly repository: RepositoryRef;
  finish(signedIn: boolean): void;
}

const SignInContext = createContext<SignIn | null>(null);
// WHY: the app draws the question, so this context holds no markup of its own.
const SignInAskedContext = createContext<SignInAsked | null>(null);

export const SignInProvider = ({ children }: { children: ComponentChildren }) => {
  const asking = useAsk<boolean>(false);
  const [repository, setRepository] = useState<RepositoryRef | null>(null);
  // WHY: `shown` lags a render behind, and asking twice in that time would make useAsk throw.
  const openRef = useRef(false);
  const { ask: openQuestion, answer } = asking;
  const { refresh: refreshMessages } = useRepositoryMessagesSeams();

  const ask = useCallback((about: RepositoryRef): Promise<boolean> => {
    if (openRef.current) {
      return Promise.resolve(false);
    }

    openRef.current = true;
    setRepository(about);

    return openQuestion().then((signedIn) => {
      openRef.current = false;

      if (signedIn) {
        refreshMessages().catch(reportBug);
      }

      return signedIn;
    });
  }, [openQuestion, refreshMessages]);

  const value = useMemo(() => ({ ask }), [ask]);
  const shown = asking.shown && repository;

  const asked = useMemo(() => (
    shown ? { repository: shown, finish: answer } : null
  ), [shown, answer]);

  return (
    <SignInContext.Provider value={value}>
      <SignInAskedContext.Provider value={asked}>{children}</SignInAskedContext.Provider>
    </SignInContext.Provider>
  );
};

export const useSignInAsked = (): SignInAsked | null => useContext(SignInAskedContext);

export const useSignIn = (): SignIn => {
  const signIn = useContext(SignInContext);

  if (!signIn) {
    throw new Error('useSignIn needs a SignInProvider above it');
  }

  return signIn;
};
