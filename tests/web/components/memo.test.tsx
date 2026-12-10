import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import memo from '@components/memo';
import { getElement } from '../support/elements';

const ANN = 'Ann';
const BOB = 'Bob';
const GLAD = 'glad';
const TIRED = 'tired';

const drawn: string[] = [];

const Name = memo(({ name, mood }: { name: string; mood: string }) => {
  drawn.push(name);

  return <p className="name__mood">{mood}</p>;
});

const Shown = memo<{ name: string }, { drawn: number }>(({ name }) => {
  drawn.push(name);

  return <p>{name}</p>;
});

describe('memo()', () => {
  it('a component given the same props again is not drawn again', () => {
    drawn.length = 0;
    const { rerender } = render(<Name name={ANN} mood={GLAD} />);
    rerender(<Name name={ANN} mood={GLAD} />);
    expect(drawn).toEqual([ANN]);
  });

  it('a component given one changed prop is drawn again', () => {
    drawn.length = 0;
    const { rerender } = render(<Name name={ANN} mood={GLAD} />);
    rerender(<Name name={ANN} mood={TIRED} />);
    expect(drawn).toEqual([ANN, ANN]);
    expect(getElement('.name__mood').textContent).toBe(TIRED);
  });

  it('a prop given only to be compared draws the component again when it changes', () => {
    drawn.length = 0;
    const { rerender } = render(<Shown name={BOB} drawn={0} />);
    rerender(<Shown name={BOB} drawn={1} />);
    expect(drawn).toEqual([BOB, BOB]);
  });
});
