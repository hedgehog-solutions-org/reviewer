import { act, fireEvent } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { vi } from 'vitest';
import Tooltip from '@components/tooltip';
import { labelTip, tip } from '@components/tooltip/tip';
import { SHOW_TIP_MS } from '@components/tooltip/tip-triggers';
import { getElement, queryElement } from './elements';

export const TipPage = ({ children }: { children: ComponentChildren }) => (
  <>
    <Tooltip />
    {children}
  </>
);

export const PULL_TIP = 'Take in what changed';
export const PUSH_TIP = 'Send your changes';
export const CLOSE_TIP = 'Close';

export const TipBar = () => (
  <TipPage>
    <button type="button" className="tip-bar__pull" {...tip(PULL_TIP)}>Pull</button>
    <button type="button" className="tip-bar__push" {...tip(PUSH_TIP)}>Push</button>
    <button type="button" className="tip-bar__close" {...labelTip(CLOSE_TIP)}>×</button>
  </TipPage>
);

export const pass = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});

// WHY: a test's own buttons are named tip-bar__<name>, as the bar's are.
export const button = (name: string) => getElement(`.tip-bar__${name}`);

export const tooltip = () => queryElement('.tooltip');

export const pointTo = (from: Element, to: Element) => {
  fireEvent.pointerOut(from, { relatedTarget: to });
  fireEvent.pointerOver(to, { relatedTarget: from });
};

export const hover = (element: Element) => pointTo(document.body, element);

export const shown = (element: Element) => {
  hover(element);
  pass(SHOW_TIP_MS);
};

export const byKeys = (element: HTMLElement) => {
  fireEvent.keyDown(document.body, { key: 'Tab' });
  act(() => element.focus());
};

// WHY: jsdom lays nothing out: here an element has a box unless it, or what holds it, is hidden.
export const drawnUnlessHidden = () => vi.spyOn(HTMLElement.prototype, 'getClientRects')
  .mockImplementation(function rects(this: HTMLElement) {
    return (this.closest('[hidden]') ? [] : [{}]) as unknown as DOMRectList;
  });
