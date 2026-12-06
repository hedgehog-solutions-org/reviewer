import { useLayoutEffect, useState } from 'preact/hooks';

interface Chosen<T> {
  readonly value: T;
  readonly shown: T;
  readonly redrawn: number;
}

const usePendingChoice = <T>(shown: T, redrawn: number): [T, (value: T) => void] => {
  const [chosen, setChosen] = useState<Chosen<T> | null>(null);
  // WHY: once the book says what it holds (an answer, a refusal, a re-read), the choice is spent.
  useLayoutEffect(() => setChosen(null), [shown, redrawn]);
  const waiting = chosen !== null && chosen.shown === shown && chosen.redrawn === redrawn;

  return [waiting ? chosen.value : shown, (value) => setChosen({ value, shown, redrawn })];
};

export default usePendingChoice;
