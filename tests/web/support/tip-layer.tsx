import {
  act, fireEvent, screen,
} from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { vi } from 'vitest';
import Tooltip from '@components/tooltip';
import { labelTip, tip } from '@components/tooltip/tip';
import { SHOW_TIP_MS } from '@components/tooltip/tip-triggers';

export const TipPage = ({ children }: { children: ComponentChildren }) => (
  <>
    <Tooltip />
    {children}
  </>
);

export const TipBar = () => (
  <TipPage>
    <button type="button" {...tip('Take in what changed')}>Pull</button>
    <button type="button" {...tip('Send your changes')}>Push</button>
    <button type="button" {...labelTip('Close')}>×</button>
  </TipPage>
);

export const pass = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});

export const button = (name: string) => screen.getByRole('button', { name });

export const tooltip = () => screen.queryByRole('tooltip');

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
