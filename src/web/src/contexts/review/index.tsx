import type { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import type { Review } from '@typings/review-context';
import ReviewContext from './review-context';
import useReviewValue from './use-review-value';

export { Opening } from './review-context';

export const ReviewProvider = ({ children }: { children: ComponentChildren }) => {
  const value = useReviewValue();

  return <ReviewContext.Provider value={value}>{children}</ReviewContext.Provider>;
};

export const useReview = (): Review => {
  const value = useContext(ReviewContext);

  if (!value) {
    throw new Error('useReview needs a ReviewProvider above it');
  }

  return value;
};
