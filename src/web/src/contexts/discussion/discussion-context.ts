import { createContext } from 'preact';
import type { DiscussionBoard, DiscussionBadge } from '@typings/discussion-context';

const DiscussionContext = createContext<DiscussionBoard | null>(null);

// WHY: the badge alone, so the repository bar is not drawn again as the open discussion changes.
export const DiscussionBadgeContext = createContext<DiscussionBadge | null>(null);

export default DiscussionContext;
