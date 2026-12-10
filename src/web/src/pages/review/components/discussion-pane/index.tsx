import {
  useCallback, useMemo, useRef, useState,
} from 'preact/hooks';
import Skeleton from '@components/skeleton';
import { useDiscussion } from '@contexts/discussion';
import type { DiscussionSheet } from '@typings/discussion-context';
import { useReview } from '@contexts/review';
import useExitCopy from '@hooks/use-exit-copy';
import type { NewComment } from '@typings/discussion';
import { useTranslator } from '@i18n/provider';
import DiscussionModel from '@models/discussion/discussion-model';
import { labelTip } from '@components/tooltip/tip';
import CommentItem from './comment-item';
import Composer from './composer';
import type { ComposerRegistry } from '../../types/composer-keys';
import usePaneKeys from './use-pane-keys';

const MODERATING_ROLES = new Set(['moderator', 'admin']);

const DiscussionPaneBody = ({ sheet }: { sheet: DiscussionSheet }) => {
  const i18n = useTranslator();

  const {
    close, retry, post, remove,
  } = useDiscussion();

  const { document: book } = useReview();
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [keys] = useState<ComposerRegistry>(() => new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const { discussion, sending } = sheet;
  const me = discussion?.me ?? null;
  const moderating = me !== null && MODERATING_ROLES.has(me.role);

  const placed = useMemo(
    () => (discussion ? DiscussionModel.threads(discussion.comments) : []),
    [discussion],
  );

  const send = useCallback(async (comment: NewComment): Promise<boolean> => {
    const written = await post(comment);

    if (!written) {
      return false;
    }

    setReplyTo(null);

    if (comment.parent === null) {
      requestAnimationFrame(() => {
        const scroll = scrollRef.current;

        if (scroll) {
          scroll.scrollTop = scroll.scrollHeight;
        }
      });
    }

    return true;
  }, [post]);

  const removeOne = useCallback((id: string) => {
    remove(id).then(() => setConfirming(null)).catch(() => {});
  }, [remove]);

  usePaneKeys(paneRef, keys, close);
  useExitCopy(paneRef);

  const title = i18n.t('discussionTitle', { book: book?.book.title ?? '' });
  const count = discussion ? i18n.tc(discussion.count, 'discussionCount', { count: discussion.count }) : '';
  const people = discussion?.people ?? [];
  const empty = discussion !== null && discussion.comments.length === 0;

  return (
    <section
      ref={paneRef}
      className="discussion"
      aria-label={title}
      data-own-keys
    >
      <header className="discussion__head">
        <h2 className="discussion__title">{title}</h2>
        <span className="discussion__count" hidden={count === ''}>{count}</span>
        <button
          className="discussion__close"
          type="button"
          {...labelTip(i18n.t('close'))}
          onClick={close}
        >
          ×
        </button>
      </header>
      <div ref={scrollRef} className="discussion__scroll">
        {sheet.loading && !discussion && <Skeleton label={i18n.t('logLoading')} rows={4} lines={3} className="discussion__skeleton" />}
        <p className="discussion__status discussion__status--failure" hidden={sheet.failure === null}>
          {sheet.failure}
          {' '}
          <button className="discussion__action" type="button" onClick={retry}>{i18n.t('retry')}</button>
        </p>
        <p className="discussion__status" hidden={!empty}>{i18n.t('discussionEmpty')}</p>
        <ol className="discussion__list" aria-label={i18n.t('discussionList')} aria-busy={sheet.loading} hidden={placed.length === 0}>
          {placed.map(({ comment, depth }) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              depth={depth}
              fresh={sheet.fresh.has(comment.id)}
              mayAnswer={!comment.removed && replyTo !== comment.id}
              mayRemove={me !== null && (comment.author.id === me.id || moderating)}
              confirming={confirming === comment.id}
              busy={sending}
              onReply={setReplyTo}
              onRemove={removeOne}
              onConfirm={setConfirming}
            >
              {replyTo === comment.id && (
                <Composer
                  people={people}
                  me={me?.id ?? null}
                  parent={comment.id}
                  sending={sending}
                  keys={keys}
                  autoFocus
                  onSend={send}
                  onCancel={() => setReplyTo(null)}
                />
              )}
            </CommentItem>
          ))}
        </ol>
      </div>
      <footer className="discussion__foot" hidden={discussion === null}>
        <p className="discussion__error" role="alert" hidden={sheet.error === null}>{sheet.error}</p>
        <p className="discussion__hint" hidden={me !== null}>{i18n.t('discussionSignInHint')}</p>
        <Composer
          people={people}
          me={me?.id ?? null}
          parent={null}
          sending={sending}
          keys={keys}
          autoFocus={replyTo === null}
          onSend={send}
        />
      </footer>
    </section>
  );
};

const DiscussionPane = () => {
  const { sheet } = useDiscussion();

  return sheet ? <DiscussionPaneBody sheet={sheet} /> : null;
};

export default DiscussionPane;
