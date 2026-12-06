import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { Publish } from '@typings/publish-context';
import PublishContext from './publish-context';
import usePublishValue from './use-publish-value';

export { PublishFocus } from './publish-context';
export { PublishStep } from '@models/sync/publish-steps';

export const PublishProvider = ({ children }: { children: ComponentChildren }) => {
  const value = usePublishValue();

  return <PublishContext.Provider value={value}>{children}</PublishContext.Provider>;
};

export const usePublish = (): Publish => {
  const value = useContext(PublishContext);

  if (!value) {
    throw new Error('usePublish needs a PublishProvider above it');
  }

  return value;
};
