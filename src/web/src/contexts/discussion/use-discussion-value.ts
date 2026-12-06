import {
  useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import type {
  Comment, Discussion, DiscussionSummary, NewComment,
} from '@typings/discussion';
import { RefusalCode } from '@domain/sync';
import { useTranslator } from '@i18n/provider';
import DiscussionModel from '@models/discussion/discussion-model';
import historyFailure from '@models/history/history-failure';
import type { DiscussionBoard, DiscussionSheet } from '@typings/discussion-context';
import { useReview } from '../review';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';
import { useSync } from '../sync';

const SUMMARY_STALE_MS = 60_000;

interface Asked {
  readonly bookId: string;
  readonly at: number;
  readonly signedIn: boolean;
}

const closedSheet = (bookId: string): DiscussionSheet => ({
  bookId,
  loading: true,
  failure: null,
  discussion: null,
  fresh: new Set(),
  sending: false,
  error: null,
});

export interface DiscussionValue extends DiscussionBoard {
  readonly summary: DiscussionSummary | null;
}

const useDiscussionValue = (): DiscussionValue => {
  const { discussion: api } = useServices();
  const i18n = useTranslator();
  const { openNow, landed } = useReview();
  const { view, offline, signInFirst } = useSync();

  const { run: askSummary } = useRequest((bookId: string) => api.summary(bookId));
  const { run: askDiscussion } = useRequest((bookId: string) => api.get(bookId));
  const { run: askRead } = useRequest((bookId: string, id: string) => api.read(bookId, id));
  const { run: askPost } = useRequest((bookId: string, made: NewComment) => api.post(bookId, made));
  const { run: askRemove } = useRequest((bookId: string, id: string) => api.remove(bookId, id));

  const [summary, setSummary] = useState<DiscussionSummary | null>(null);
  const [sheet, setSheet] = useState<DiscussionSheet | null>(null);
  const sheetRef = useRef<DiscussionSheet | null>(null);
  const askedRef = useRef<Asked | null>(null);

  const linked = view !== null && view.repository !== null && !view.bookRemoved
    && !view.unreadableLink;

  const signedIn = view?.signedIn ?? false;

  const draw = useCallback((next: DiscussionSheet | null) => {
    sheetRef.current = next;
    setSheet(next);
  }, []);

  const change = useCallback((bookId: string, edit: (now: DiscussionSheet) => DiscussionSheet) => {
    const { current } = sheetRef;

    if (current?.bookId === bookId) {
      draw(edit(current));
    }
  }, [draw]);

  useEffect(() => {
    if (!linked) {
      askedRef.current = null;
      setSummary(null);

      return;
    }

    if (offline) {
      return;
    }

    const { bookId } = openNow();
    const last = askedRef.current;
    const now = Date.now();

    if (last?.bookId === bookId && last.signedIn === signedIn && now - last.at < SUMMARY_STALE_MS) {
      return;
    }

    askedRef.current = { bookId, at: now, signedIn };

    if (last?.bookId !== bookId) {
      setSummary(null);
    }

    askSummary(bookId).then((answer) => {
      if (answer?.ok && openNow().bookId === bookId) {
        setSummary(answer.data);
      }
    }).catch(reportBug);
  }, [view, linked, signedIn, offline, openNow, askSummary]);

  const markRead = useCallback(async (bookId: string, discussion: Discussion) => {
    const last = discussion.comments[discussion.comments.length - 1];

    if (!discussion.me || !last || !discussion.unread) {
      return;
    }

    const answer = await askRead(bookId, last.id);

    if (answer?.ok && openNow().bookId === bookId) {
      setSummary(answer.data);
    }
  }, [askRead, openNow]);

  const load = useCallback(async (bookId: string) => {
    const answer = await askDiscussion(bookId);

    if (!answer?.ok) {
      change(bookId, (current) => ({
        ...current,
        loading: false,
        failure: historyFailure(answer, 'discussionBookRemoved', i18n),
      }));

      return;
    }

    const discussion = answer.data;
    const me = discussion.me?.id ?? null;
    const fresh = DiscussionModel.fresh(discussion.comments, discussion.unread, me);

    change(bookId, (current) => ({
      ...current, loading: false, failure: null, discussion, fresh,
    }));

    setSummary({ count: discussion.count, unread: discussion.unread });
    await markRead(bookId, discussion);
  }, [askDiscussion, change, i18n, markRead]);

  const open = useCallback(() => {
    const { bookId } = openNow();
    draw(closedSheet(bookId));
    load(bookId).catch(reportBug);
  }, [openNow, draw, load]);

  const close = useCallback(() => draw(null), [draw]);

  const retry = useCallback(() => {
    const { current } = sheetRef;

    if (!current) {
      return;
    }

    draw({ ...current, loading: true, failure: null });
    load(current.bookId).catch(reportBug);
  }, [draw, load]);

  const refused = useCallback((answer: Parameters<typeof historyFailure>[0]): string => (
    answer?.code === RefusalCode.SignInNeeded
      ? i18n.t('discussionSignInFirst')
      : historyFailure(answer, 'discussionBookRemoved', i18n)
  ), [i18n]);

  const post = useCallback(async (comment: NewComment): Promise<Comment | null> => {
    const { current } = sheetRef;

    if (!current?.discussion || current.sending) {
      return null;
    }

    const { bookId } = current;

    if (!current.discussion.me) {
      if (!await signInFirst()) {
        return null;
      }

      // WHY: who is signed in, and so who may remove what, comes with the discussion.
      await load(bookId);
    }

    change(bookId, (sheetNow) => ({ ...sheetNow, sending: true, error: null }));
    const answer = await askPost(bookId, comment);

    if (!answer?.ok) {
      change(bookId, (sheetNow) => ({ ...sheetNow, sending: false, error: refused(answer) }));

      return null;
    }

    const written = answer.data;

    change(bookId, (sheetNow) => {
      const discussion = sheetNow.discussion!;
      const known = discussion.people.some((person) => person.id === written.author.id);

      return {
        ...sheetNow,
        sending: false,
        discussion: {
          ...discussion,
          comments: [...discussion.comments, written],
          people: known ? discussion.people : [...discussion.people, written.author],
          count: discussion.count + 1,
        },
      };
    });

    setSummary((before) => (before ? { ...before, count: before.count + 1 } : before));

    return written;
  }, [signInFirst, load, change, askPost, refused]);

  const remove = useCallback(async (id: string): Promise<boolean> => {
    const { current } = sheetRef;

    if (!current?.discussion || current.sending) {
      return false;
    }

    const { bookId } = current;
    change(bookId, (sheetNow) => ({ ...sheetNow, sending: true, error: null }));
    const answer = await askRemove(bookId, id);

    if (!answer?.ok) {
      change(bookId, (sheetNow) => ({ ...sheetNow, sending: false, error: refused(answer) }));

      return false;
    }

    change(bookId, (sheetNow) => {
      const discussion = sheetNow.discussion!;

      return {
        ...sheetNow,
        sending: false,
        discussion: {
          ...discussion,
          comments: discussion.comments.map((comment) => (comment.id === id
            ? {
              ...comment, text: '', mentions: [], removed: true,
            }
            : comment)),
          count: Math.max(0, discussion.count - 1),
        },
      };
    });

    setSummary((before) => (before ? { ...before, count: Math.max(0, before.count - 1) } : before));

    return true;
  }, [change, askRemove, refused]);

  // WHY: another book opened (or the same one again) closes the discussion of the one before.
  const tick = landed?.tick ?? 0;
  const tickRef = useRef(tick);

  useLayoutEffect(() => {
    if (tickRef.current === tick) {
      return;
    }

    tickRef.current = tick;
    close();
  }, [tick, close]);

  return useMemo(() => ({
    summary, sheet, open, close, retry, post, remove,
  }), [summary, sheet, open, close, retry, post, remove]);
};

export default useDiscussionValue;
