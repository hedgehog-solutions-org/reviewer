import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import UpdateContext, { type Update } from './update-context';
import useUpdateValue from './use-update-value';

export type { Update } from './update-context';

export const UpdateProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useUpdateValue();

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
};

export const useUpdate = (): Update => {
  const value = useContext(UpdateContext);

  if (!value) {
    throw new Error('useUpdate needs an UpdateProvider above it');
  }

  return value;
};
