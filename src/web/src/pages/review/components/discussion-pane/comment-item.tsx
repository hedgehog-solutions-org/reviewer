import type { ComponentChildren } from 'preact';
import CommentVia from '@domain/discussion';
import type { Comment } from '@typings/discussion';
import Enums from '@domain/enums';
import { useTranslator } from '@i18n/provider';
import DiscussionModel from '@models/discussion/discussion-model';
import HistoryModel from '@models/history/history-model';
import { tip } from '@components/tooltip/tip';

interface Props {
  readonly comment: Comment;
  readonly depth: number;
  readonly fresh: boolean;
  readonly mayAnswer: boolean;
  readonly mayRemove: boolean;
  readonly confirming: boolean;
  readonly busy: boolean;
  readonly children?: ComponentChildren;
  onReply(id: string): void;
  onRemove(id: string): void;
  onConfirm(id: string | null): void;
}

const CommentText = ({ comment }: { comment: Comment }) => {
  const segments = DiscussionModel.segments(comment.text, comment.mentions);

  return (
    <p className="discussion__text">
      {segments.map((segment, index) => (segment.mention
        // eslint-disable-next-line react/no-array-index-key
        ? <span key={index} className="discussion__mention">{segment.text}</span>
        : segment.text))}
    </p>
  );
};

const CommentItem = ({
  comment, depth, fresh, mayAnswer, mayRemove, confirming, busy, children,
  onReply, onRemove, onConfirm,
}: Props) => {
  const i18n = useTranslator();
  const byEmail = Enums.parse(CommentVia, comment.via) === CommentVia.Email;

  const className = ['discussion__comment', fresh && 'discussion__comment--fresh',
    comment.removed && 'discussion__comment--removed'].filter(Boolean).join(' ');

  return (
    <li className={className} style={{ '--depth': depth }} data-comment={comment.id}>
      <header className="discussion__meta">
        <span className="discussion__author">{comment.author.name}</span>
        <time className="discussion__when" dateTime={comment.at}>{HistoryModel.when(comment.at, i18n)}</time>
        <span className="discussion__via" hidden={!byEmail} {...tip(i18n.t('discussionByEmailTitle'))}>
          {i18n.t('discussionByEmail')}
        </span>
        <span className="discussion__fresh" hidden={!fresh}>{i18n.t('discussionNew')}</span>
      </header>
      {comment.removed
        ? <p className="discussion__text discussion__text--removed">{i18n.t('discussionRemoved')}</p>
        : <CommentText comment={comment} />}
      <div className="discussion__actions" hidden={comment.removed}>
        {mayAnswer && (
          <button className="discussion__action discussion__action--reply" type="button" disabled={busy} onClick={() => onReply(comment.id)}>
            {i18n.t('discussionReply')}
          </button>
        )}
        {mayRemove && !confirming && (
          <button className="discussion__action discussion__action--remove" type="button" disabled={busy} onClick={() => onConfirm(comment.id)}>
            {i18n.t('discussionRemove')}
          </button>
        )}
        {mayRemove && confirming && (
          <span className="discussion__confirm">
            {i18n.t('discussionRemoveAsk')}
            {' '}
            <button
              className="discussion__action discussion__action--danger"
              type="button"
              disabled={busy}
              onClick={() => onRemove(comment.id)}
            >
              {i18n.t('discussionRemoveYes')}
            </button>
            <button className="discussion__action" type="button" onClick={() => onConfirm(null)}>
              {i18n.t('cancel')}
            </button>
          </span>
        )}
      </div>
      {children}
    </li>
  );
};

export default CommentItem;
