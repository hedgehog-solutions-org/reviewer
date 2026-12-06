import SignInDialog from '@components/sign-in-dialog';
import type { RepositoryRef } from '@typings/repository';
import { SignInFormContext, useSignInAsked, useSignInQuestion } from '@contexts/sign-in';

interface Props {
  repository: RepositoryRef;
  finish(signedIn: boolean): void;
}

const Question = ({ repository, finish }: Props) => {
  const form = useSignInQuestion(repository, finish);

  return (
    <SignInFormContext.Provider value={form}>
      <SignInDialog />
    </SignInFormContext.Provider>
  );
};

const SignInQuestion = () => {
  const asked = useSignInAsked();

  return asked && <Question repository={asked.repository} finish={asked.finish} />;
};

export default SignInQuestion;
