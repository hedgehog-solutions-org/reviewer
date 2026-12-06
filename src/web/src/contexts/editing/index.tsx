import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { Editing } from '@typings/editing-context';
import EditingContext from './editing-context';
import useEditingValue from './use-editing-value';

export { GuardOutcome, type GuardResult } from './edit-guard';

export const EditingProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useEditingValue();

  return <EditingContext.Provider value={value}>{children}</EditingContext.Provider>;
};

export const useEditing = (): Editing => {
  const value = useContext(EditingContext);

  if (!value) {
    throw new Error('useEditing needs an EditingProvider above it');
  }

  return value;
};
