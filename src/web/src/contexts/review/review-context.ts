import { createContext } from 'preact';
import type { Review } from '@typings/review-context';

export enum Opening {
  Opened = 'opened',
  Refused = 'refused',
  NoAnswer = 'no-answer',
  Dropped = 'dropped',
}

const ReviewContext = createContext<Review | null>(null);

export default ReviewContext;
