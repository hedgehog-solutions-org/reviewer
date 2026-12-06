import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { SignInForm } from '../types/sign-in-form';

export const SignInFormContext = createContext<SignInForm | null>(null);

export const useSignInForm = (): SignInForm => {
  const form = useContext(SignInFormContext);

  if (!form) {
    throw new Error('useSignInForm needs a question asked through useSignIn');
  }

  return form;
};
