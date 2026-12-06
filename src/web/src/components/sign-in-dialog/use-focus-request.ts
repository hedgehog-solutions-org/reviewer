import { useLayoutEffect, useRef } from 'preact/hooks';
import { SignInField } from '@models/sign-in-model';
import { useSignInForm } from '@contexts/sign-in/sign-in-form';

const useFocusRequest = (field: SignInField) => {
  const { focus } = useSignInForm();
  const ref = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    if (focus.field === field) {
      ref.current?.focus();
    }
  }, [focus, field]);

  return ref;
};

export default useFocusRequest;
