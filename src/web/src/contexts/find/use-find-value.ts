import {
  useCallback, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import type Direction from '@domain/direction';
import FindModel from '@models/find/find-model';
import { valuesOf } from '@models/issue-slots';
import type { FindAnchor } from '@typings/find';
import type { ValueText } from '@typings/issue-slots';
import type { Find } from '@typings/find-context';
import { useDiscussionBadge } from '../discussion';
import { useReview } from '../review';

const UNREAD: readonly ValueText[] = [];
const AS_SAVED = () => undefined;

const useFindValue = (): Find => {
  const {
    document, bookId, recordIndex, selectRecord,
  } = useReview();

  const discussing = useDiscussionBadge().opened;
  const [shown, setShown] = useState(false);
  const [query, setQueryState] = useState('');
  const [anchor, setAnchor] = useState<FindAnchor>({ record: 0, value: -1, start: 0 });
  const [asked, setAsked] = useState(0);
  const [moved, setMoved] = useState(0);

  const read = useMemo(() => (
    shown && document ? FindModel.read(valuesOf(document, AS_SAVED)) : UNREAD
  ), [shown, document]);

  const matches = useMemo(() => FindModel.matches(read, query), [read, query]);

  const at = FindModel.from(matches, anchor);
  const current = matches[at] ?? null;

  const nowRef = useRef({
    shown, recordIndex, matches, at, current, discussing,
  });

  useLayoutEffect(() => {
    nowRef.current = {
      shown, recordIndex, matches, at, current, discussing,
    };
  });

  // WHY: the search starts from the record the person is at, as a browser's does from the caret.
  const open = useCallback(() => {
    const now = nowRef.current;

    if (now.discussing) {
      return;
    }

    const seed = FindModel.seed(window.getSelection()?.toString() ?? '');

    if (seed) {
      setQueryState(seed);
    }

    if (!now.shown) {
      setAnchor({ record: now.recordIndex, value: -1, start: 0 });
    }

    setShown(true);
    setAsked((before) => before + 1);
    setMoved((before) => before + 1);
  }, []);

  const close = useCallback(() => setShown(false), []);

  const setQuery = useCallback((text: string) => {
    setQueryState(text);
    setMoved((before) => before + 1);
  }, []);

  const step = useCallback((direction: Direction) => {
    const now = nowRef.current;
    const match = now.matches[FindModel.step(now.at, now.matches.length, direction)];

    if (match) {
      setAnchor(FindModel.anchorOf(match));
      setMoved((before) => before + 1);
    }
  }, []);

  // WHY: a place in one book is none in another: there the search starts from its own record.
  useLayoutEffect(() => {
    setAnchor({ record: nowRef.current.recordIndex, value: -1, start: 0 });
  }, [bookId]);

  // WHY: the discussion covers the transcript: nothing found there could be seen.
  useLayoutEffect(() => {
    if (discussing) {
      setShown(false);
    }
  }, [discussing]);

  // WHY: only a step or a new text moves to the match; an edit that changes the matches does not.
  useLayoutEffect(() => {
    const now = nowRef.current;

    if (now.shown && now.current) {
      selectRecord(now.current.record);
    }
  }, [moved, selectRecord]);

  return useMemo(() => ({
    shown,
    query,
    count: matches.length,
    position: at + 1,
    current,
    asked,
    moved,
    open,
    close,
    setQuery,
    step,
  }), [shown, query, matches, at, current, asked, moved, open, close, setQuery, step]);
};

export default useFindValue;
