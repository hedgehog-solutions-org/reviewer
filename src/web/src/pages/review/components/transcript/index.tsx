import { useEffect, useRef } from 'preact/hooks';
import Skeleton from '@components/skeleton';
import { useCommitOpen } from '@contexts/commit';
import { useEditing } from '@contexts/editing';
import { useHistoryOpen } from '@contexts/history';
import { useReview } from '@contexts/review';
import type BookDocument from '@domain/book';
import { useTranslator } from '@i18n/provider';
import useRecordScroll from '../../hooks/use-record-scroll';
import Empty from './empty';
import PartSection from './part';
import PlaceKeeper from './place-keeper';
import useTranscriptMarks from './use-transcript-marks';

const MARKS = '.record__sync, .part__sync, .record__written, .part__written';
const PART_ROWS = 5;

const firstIndexes = (document: BookDocument): number[] => {
  let first = 0;

  return document.parts.map((part) => {
    const at = first;
    first += part.records.length;

    return at;
  });
};

const recordAt = (event: Event): HTMLElement | null => (
  event.target instanceof Element ? event.target.closest<HTMLElement>('.record') : null
);

const marked = (target: EventTarget | null): boolean => (
  target instanceof Element && target.closest(MARKS) !== null
);

const isValue = (target: EventTarget | null): boolean => (
  target instanceof Element && target.closest('.value') !== null
);

const Transcript = () => {
  const i18n = useTranslator();
  const { setStatus } = useEditing();

  const {
    document, openParts, done, recordIndex, locked, redrawn, landed, bookId, selectRecord,
    revealed, setDone, listed, books, togglePart, entering,
  } = useReview();

  const transcriptRef = useRef<HTMLDivElement>(null);

  const onTick = useRecordScroll({
    transcriptRef, document, done, recordIndex, revealed, setDone,
  });

  const marks = useTranscriptMarks();
  const openCommit = useCommitOpen();
  const openHistory = useHistoryOpen();

  useEffect(() => {
    const transcript = transcriptRef.current;

    const select = (event: Event) => {
      // WHY: what a chip or a line opens saves the value being edited first, so it keeps the focus.
      if (event.type === 'mousedown' && marked(event.target)) {
        event.preventDefault();
      }

      const card = recordAt(event);
      const fromValue = event.type !== 'focusin' || isValue(event.target);

      if (card && fromValue) {
        selectRecord(Number(card.dataset.record));
      }
    };

    const refuse = (event: Event) => event.preventDefault();
    // WHY: one listener for every card, and Preact has no focusin prop that the lint rules accept.
    transcript?.addEventListener('mousedown', select);
    transcript?.addEventListener('focusin', select);
    transcript?.addEventListener('drop', refuse);

    return () => {
      transcript?.removeEventListener('mousedown', select);
      transcript?.removeEventListener('focusin', select);
      transcript?.removeEventListener('drop', refuse);
    };
  }, [selectRecord]);

  const noBook = listed && books.every((book) => book.error);
  const opening = entering && !document && !noBook;
  const firsts = document ? firstIndexes(document) : [];
  let content = null;

  if (opening) {
    content = <Skeleton label={i18n.t('opening')} lang={i18n.language} rows={PART_ROWS} className="transcript__skeleton" />;
  } else if (!document) {
    content = noBook && <Empty message={i18n.t('noBooks')} />;
  } else if (!document.parts.length) {
    content = <Empty message={i18n.t('noRecords')} />;
  } else {
    content = document.parts.map((part, n) => {
      const first = firsts[n] ?? 0;
      const inPart = recordIndex >= first && recordIndex < first + part.records.length;

      return (
        <PartSection
          key={part.id}
          bookId={bookId}
          part={part}
          marks={marks}
          first={first}
          open={openParts.has(part.id)}
          selected={inPart ? recordIndex : -1}
          done={done}
          locked={locked}
          redrawn={redrawn}
          onToggle={togglePart}
          onStatus={setStatus}
          onTick={onTick}
          onChip={openCommit}
          onLine={openHistory}
        />
      );
    });
  }

  return (
    <div className="panes__body">
      <div
        ref={transcriptRef}
        className={locked ? 'transcript transcript--busy' : 'transcript'}
        lang="uk"
        aria-busy={locked}
      >
        <PlaceKeeper
          transcriptRef={transcriptRef}
          landing={landed?.tick ?? 0}
          bookId={bookId}
          document={document}
        >
          {content}
        </PlaceKeeper>
      </div>
    </div>
  );
};

export default Transcript;
