import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import useAliveRef, { type AliveRef } from '@hooks/use-alive-ref';

const mount = () => {
  const seen: { ref: AliveRef | null } = { ref: null };

  const Owner = () => {
    seen.ref = useAliveRef();

    return null;
  };

  const view = render(<Owner />);

  return { ...view, alive: () => seen.ref?.current, ref: () => seen.ref! };
};

describe('useAliveRef()', () => {
  it('is alive while the component is on the page', () => {
    const { alive } = mount();
    expect(alive()).toBe(true);
  });

  it('is no longer alive once the component has gone', () => {
    const { alive, unmount } = mount();
    unmount();
    expect(alive()).toBe(false);
  });

  it('can be ended by its owner before the component goes', () => {
    const { alive, ref } = mount();
    ref().current = false;
    expect(alive()).toBe(false);
  });
});
