import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { RepositoryRef } from '@domain/repository';
import type { FocusRequest, SignInStep } from '@models/sign-in-model';

export interface SignInForm {
  readonly repository: RepositoryRef;
  readonly showAddress: boolean;
  readonly step: SignInStep;
  readonly busy: boolean;
  readonly error: string;
  readonly email: string;
  readonly code: string;
  readonly name: string;
  readonly consent: boolean;
  readonly asksName: boolean;
  readonly asksConsent: boolean;
  readonly focus: FocusRequest;
  setEmail(value: string): void;
  setCode(value: string): void;
  setName(value: string): void;
  setConsent(value: boolean): void;
  submit(): void;
  sendCode(): void;
  otherAddress(): void;
  cancel(): void;
}

export const SignInFormContext = createContext<SignInForm | null>(null);

export const useSignInForm = (): SignInForm => {
  const form = useContext(SignInFormContext);

  if (!form) {
    throw new Error('useSignInForm needs a question asked through useSignIn');
  }

  return form;
};
