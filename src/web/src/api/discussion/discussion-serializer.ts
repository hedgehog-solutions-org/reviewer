import type { NewComment } from '@typings/discussion';
import bookPath from '../book-path';

export const serializeDiscussionToApi = (id: string): string => bookPath(id, 'discussion');

export const serializeSummaryToApi = (id: string): string => bookPath(id, 'discussion/summary');

export const serializeReadToApi = (id: string): string => bookPath(id, 'discussion/read');

export const serializeCommentToApi = (id: string, comment: string): string => (
  bookPath(id, `discussion/${encodeURIComponent(comment)}`)
);

export const serializeNewCommentToApi = (comment: NewComment) => ({
  text: comment.text,
  parent: comment.parent,
  mentions: [...comment.mentions],
});
