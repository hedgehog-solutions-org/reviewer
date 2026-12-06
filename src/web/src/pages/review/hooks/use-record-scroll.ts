import type { RefObject } from 'preact';
import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import type { Revealed } from '@contexts/review';
import type BookDocument from '@domain/book';

interface Needs {
  readonly transcriptRef: RefObject<HTMLDivElement | null>;
  readonly document: BookDocument | null;
  readonly done: ReadonlySet<string>;
  readonly recordIndex: number;
  readonly revealed: Revealed | null;
  setDone(recordIndex: number, done: boolean): void;
}

// WHY: the cards are memoized several levels down; the transcript finds one by its index.
const cardOf = (transcript: HTMLElement, index: number) => (
  transcript.querySelector<HTMLElement>(`.record[data-record="${index}"]`)
);

const useRecordScroll = ({
  transcriptRef, document, done, recordIndex, revealed, setDone,
}: Needs): (recordIndex: number, done: boolean) => void => {
  const tickedRef = useRef<number | null>(null);
  const doneRef = useRef(done);

  useLayoutEffect(() => {
    const transcript = transcriptRef.current;

    if (revealed && transcript) {
      cardOf(transcript, revealed.index)?.scrollIntoView({ block: 'start' });
    }
  }, [transcriptRef, revealed]);

  useLayoutEffect(() => {
    if (done === doneRef.current) {
      return;
    }

    doneRef.current = done;
    const ticked = tickedRef.current;
    tickedRef.current = null;
    const transcript = transcriptRef.current;
    const id = ticked === null ? undefined : document?.entries[ticked]?.record.id;
    const movedOn = ticked !== null && recordIndex === ticked + 1;

    if (!movedOn || !transcript || !id || !done.has(id)) {
      return;
    }

    const card = cardOf(transcript, ticked);
    const next = cardOf(transcript, ticked + 1);

    if (!card || !next) {
      return;
    }

    transcript.scrollBy({ top: next.offsetTop - card.offsetTop, behavior: 'smooth' });
  }, [transcriptRef, document, done, recordIndex]);

  return useCallback((index: number, isDone: boolean) => {
    tickedRef.current = isDone ? index : null;
    setDone(index, isDone);
  }, [setDone]);
};

export default useRecordScroll;
