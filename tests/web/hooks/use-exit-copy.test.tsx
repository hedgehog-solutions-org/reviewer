import { render } from '@testing-library/preact';
import { useRef } from 'preact/hooks';
import {
  afterEach, describe, expect, it,
} from 'vitest';
import useExitCopy, { leaveExitCopy } from '@hooks/use-exit-copy';
import runningAnimations, { type RunningAnimations } from '../support/running-animations';

const TYPED = 'Bohdan';
const CHOSEN = 'Dark';

const Pane = () => {
  const ref = useRef<HTMLDivElement>(null);
  useExitCopy(ref);

  return (
    <div ref={ref} className="pane" id="pane" role="dialog" aria-modal="true" aria-label="Pane">
      <label htmlFor="pane-name">
        Name
        <input id="pane-name" defaultValue="Olena" />
      </label>
      <select aria-label="Theme">
        <option>Light</option>
        <option>{CHOSEN}</option>
      </select>
      <input type="radio" name="pane-theme" aria-label="Light" defaultChecked />
      <div className="pane__scroll">long</div>
    </div>
  );
};

const Frame = ({ shown }: { shown: boolean }) => <div className="frame">{shown && <Pane />}</div>;

const copies = () => [...document.querySelectorAll<HTMLElement>('[data-closing]')];

describe('useExitCopy()', () => {
  let animations: RunningAnimations | null = null;

  afterEach(() => {
    animations?.remove();
    animations = null;
    copies().forEach((copy) => copy.remove());
  });

  it('leaves nothing behind where nothing is animated, as in jsdom', () => {
    const { container, unmount } = render(<Pane />);
    unmount();
    expect(container).toBeEmptyDOMElement();
    expect(copies()).toEqual([]);
  });

  it('leaves nothing behind when the element has no exit animation', () => {
    animations = runningAnimations(() => false);
    const { container, unmount } = render(<Pane />);
    unmount();
    expect(container).toBeEmptyDOMElement();
  });

  it('a copy takes the place of what closed, marked as closing, until its animation ends', async () => {
    animations = runningAnimations();
    const { container, unmount } = render(<Pane />);
    unmount();
    const [copy] = copies();
    expect(copy).toHaveClass('pane');
    expect(copy?.parentElement).toBe(container);
    expect(container.querySelectorAll('.pane')).toHaveLength(1);
    await animations.end();
    expect(container).toBeEmptyDOMElement();
  });

  it('nothing can reach the copy: it is inert, hidden from assistive technology, and has no ids', () => {
    animations = runningAnimations();
    const { unmount } = render(<Pane />);
    unmount();
    const [copy] = copies();
    expect(copy).toHaveAttribute('inert');
    expect(copy).toHaveAttribute('aria-hidden', 'true');
    expect(copy).not.toHaveAttribute('id');
    expect(copy?.querySelectorAll('[id]')).toHaveLength(0);
  });

  it('the copy is no dialog, and its radios are in no group with those of what opens again', () => {
    animations = runningAnimations();
    render(<Pane />).unmount();
    const [copy] = copies();
    render(<Pane />);
    expect(copy).not.toHaveAttribute('role');
    expect(copy).not.toHaveAttribute('aria-modal');
    expect(copy?.querySelectorAll('[name]')).toHaveLength(0);
    expect(copy?.querySelector('input[type="radio"]')).toBeChecked();
    expect(document.querySelector('.pane:not([data-closing]) input[type="radio"]')).toBeChecked();
  });

  it('a copy taken away with its place before its animation ends goes with it, and its end finds it gone', async () => {
    animations = runningAnimations();
    const { container, rerender, unmount } = render(<Frame shown />);
    rerender(<Frame shown={false} />);
    expect(container.querySelector('.frame > [data-closing]')).toHaveClass('pane');
    unmount();
    expect(copies()).toEqual([]);
    await animations.end();
    expect(copies()).toEqual([]);
    expect(container).toBeEmptyDOMElement();
  });

  it('the copy looks as what closed did: what was typed, chosen and scrolled to', () => {
    animations = runningAnimations();
    const { container, unmount } = render(<Pane />);
    container.querySelector('input')!.value = TYPED;
    container.querySelector('select')!.selectedIndex = 1;
    container.querySelector('.pane__scroll')!.scrollTop = 120;
    unmount();
    const [copy] = copies();
    expect(copy?.querySelector('input')?.value).toBe(TYPED);
    expect(copy?.querySelector('select')?.value).toBe(CHOSEN);
    expect(copy?.querySelector('.pane__scroll')?.scrollTop).toBe(120);
  });

  it('an element already off the page leaves no copy', () => {
    animations = runningAnimations();
    const loose = document.createElement('div');
    leaveExitCopy(loose);
    expect(copies()).toEqual([]);
  });
});
