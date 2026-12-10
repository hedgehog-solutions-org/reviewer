import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import { useFind } from '@contexts/find';
import FindModel from '@models/find/find-model';
import TextHighlights from '@platform/text-highlights';
import type { FindMatch } from '@typings/find';
import { pointAt, rangeBetween } from '../../hooks/text-offsets';

const ALL = 'find';
const CURRENT = 'find-current';

// WHY: only the match gone to is selected in the end: the others need no range that follows text.
const fixedBetween = (value: HTMLElement, start: number, end: number): StaticRange => {
  const [startContainer, startOffset] = pointAt(value, start);
  const [endContainer, endOffset] = pointAt(value, end);

  return new StaticRange({
    startContainer, startOffset, endContainer, endOffset,
  });
};

const holds = (value: HTMLElement, match: FindMatch | null): boolean => (
  match !== null && Number(value.dataset.record) === match.record && value.dataset.key === match.key
);

// WHY: a match is brought to the middle only when it is out of sight, under a part's heading too.
const wayTo = (transcript: HTMLElement, range: Range): number => {
  const rect = range.getBoundingClientRect();
  const around = transcript.getBoundingClientRect();
  const top = around.top + (parseFloat(getComputedStyle(transcript).scrollPaddingTop) || 0);
  const inSight = rect.top >= top && rect.bottom <= around.bottom;

  return inSight ? 0 : (rect.top + rect.bottom - top - around.bottom) / 2;
};

const useFindMarks = (): (() => Range | null) => {
  const {
    shown, query, current, moved,
  } = useFind();

  const currentRef = useRef<Range | null>(null);
  const seenRef = useRef(moved);

  useLayoutEffect(() => {
    const transcript = document.querySelector<HTMLElement>('.transcript');

    if (!shown || !transcript) {
      return undefined;
    }

    // WHY: a text with no match has nowhere to go: a match that comes later is not a move to it.
    if (!current) {
      seenRef.current = moved;
    }

    const draw = () => {
      const others: StaticRange[] = [];
      let own: Range | null = null;

      transcript.querySelectorAll<HTMLElement>('.value').forEach((value) => {
        const mine = holds(value, current);

        FindModel.ranges(value.textContent ?? '', query).forEach(({ start, end }, nth) => {
          if (mine && nth === current?.nth) {
            own = rangeBetween(value, start, end);
          } else {
            others.push(fixedBetween(value, start, end));
          }
        });
      });

      TextHighlights.show(ALL, others);
      TextHighlights.show(CURRENT, own ? [own] : []);
      currentRef.current = own;

      if (own && seenRef.current !== moved) {
        seenRef.current = moved;
        transcript.scrollTop += wayTo(transcript, own);
      }
    };

    draw();
    // WHY: a value draws its own text, a folded part its records and typing changes them: watched.
    const observer = new MutationObserver(draw);
    observer.observe(transcript, { childList: true, subtree: true, characterData: true });

    return () => {
      observer.disconnect();
      TextHighlights.clear(ALL);
      TextHighlights.clear(CURRENT);
      currentRef.current = null;
    };
  }, [shown, query, current, moved]);

  return useCallback(() => currentRef.current, []);
};

export default useFindMarks;
