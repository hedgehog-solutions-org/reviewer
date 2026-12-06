import type { ComponentChildren } from 'preact';
import { useContext, useMemo } from 'preact/hooks';
import type { DiscussionBadge, DiscussionBoard } from '@typings/discussion-context';
import DiscussionContext, { DiscussionBadgeContext } from './discussion-context';
import useDiscussionValue from './use-discussion-value';

export const DiscussionProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useDiscussionValue();

  const {
    summary, sheet, open, close,
  } = value;

  const opened = sheet !== null;

  const badge = useMemo(() => ({
    summary, opened, toggle: opened ? close : open,
  }), [summary, opened, open, close]);

  return (
    <DiscussionContext.Provider value={value}>
      <DiscussionBadgeContext.Provider value={badge}>{children}</DiscussionBadgeContext.Provider>
    </DiscussionContext.Provider>
  );
};

export const useDiscussion = (): DiscussionBoard => {
  const value = useContext(DiscussionContext);

  if (!value) {
    throw new Error('useDiscussion needs a DiscussionProvider above it');
  }

  return value;
};

const NO_BADGE: DiscussionBadge = { summary: null, opened: false, toggle: () => {} };

export const useDiscussionBadge = (): DiscussionBadge => (
  useContext(DiscussionBadgeContext) ?? NO_BADGE
);
