import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import memo from '@components/memo';

const drawn: string[] = [];

const Name = memo(({ name, mood }: { name: string; mood: string }) => {
  drawn.push(name);

  return <p>{`${name} is ${mood}`}</p>;
});

const Shown = memo<{ name: string }, { drawn: number }>(({ name }) => {
  drawn.push(name);

  return <p>{name}</p>;
});

describe('memo', () => {
  it('a component given the same props again is not drawn again', () => {
    drawn.length = 0;
    const { rerender } = render(<Name name="Ann" mood="glad" />);
    rerender(<Name name="Ann" mood="glad" />);
    expect(drawn).toEqual(['Ann']);
  });

  it('a component given one changed prop is drawn again', () => {
    drawn.length = 0;
    const { rerender, getByText } = render(<Name name="Ann" mood="glad" />);
    rerender(<Name name="Ann" mood="tired" />);
    expect(drawn).toEqual(['Ann', 'Ann']);
    expect(getByText('Ann is tired')).toBeInTheDocument();
  });

  it('a prop given only to be compared draws the component again when it changes', () => {
    drawn.length = 0;
    const { rerender } = render(<Shown name="Bob" drawn={0} />);
    rerender(<Shown name="Bob" drawn={1} />);
    expect(drawn).toEqual(['Bob', 'Bob']);
  });
});
