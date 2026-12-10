import { act, fireEvent } from '@testing-library/preact';
import { useRef } from 'preact/hooks';
import {
  type Mock, afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Divider from '@pages/review/components/divider';
import { reviewingAppState } from '../../../../support/app-state';
import fakeHttp, { ok } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import flush from '../../../../support/flush';
import tipOf from '../../../../support/tips';
import { queryElement } from '../../../../support/elements';

const PANES = { left: 0, width: 1000 };
const SCAN_WIDTH = 400;
const DIVIDER_LEFT = 300;

interface Spies {
  onShare: Mock<(share: number) => void>;
  onGrab: Mock<(grabbed: boolean) => void>;
}

const Harness = ({ onShare, onGrab }: Spies) => {
  const panesRef = useRef<HTMLDivElement>(null);
  const scanRef = useRef<HTMLDivElement>(null);

  return (
    <div ref={panesRef} className="panes">
      <div ref={scanRef} className="scan" />
      <Divider panesRef={panesRef} scanRef={scanRef} onShare={onShare} onGrab={onGrab} />
    </div>
  );
};

const rectOf = (left: number, width: number) => ({
  left,
  width,
  top: 0,
  height: 100,
  right: left + width,
  bottom: 100,
  x: left,
  y: 0,
  toJSON: () => ({}),
});

const mount = () => {
  const spies: Spies = { onShare: vi.fn(), onGrab: vi.fn() };
  const http = fakeHttp({ 'PUT /api/settings': ok(reviewingAppState()) });
  const result = renderApp(<Harness {...spies} />, { http, state: reviewingAppState() });
  const divider = result.container.querySelector<HTMLElement>('.panes__divider')!;
  const panes = result.container.querySelector<HTMLElement>('.panes')!;

  return {
    ...result, ...spies, http, divider, panes,
  };
};

const saved = (http: { calls: readonly { method: string; body: unknown }[] }) => (
  http.calls.filter((call) => call.method === 'PUT').map((call) => call.body)
);

describe('the divider between the scan and the transcript', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
      if (this.classList.contains('panes')) {
        return rectOf(PANES.left, PANES.width);
      }

      if (this.classList.contains('scan')) {
        return rectOf(0, SCAN_WIDTH);
      }

      return rectOf(DIVIDER_LEFT, 6);
    });

    Element.prototype.setPointerCapture = vi.fn();
  });

  afterEach(() => vi.restoreAllMocks());

  const grab = (divider: Element, clientX = 303) => fireEvent.pointerDown(
    divider,
    { button: 0, clientX, pointerId: 4 },
  );

  it('says what dragging it does', () => {
    expect(tipOf(mount().divider)).toContain('Drag to give the scan');
  });

  it('pressing it takes the pointer and does not move the caret in the transcript', () => {
    const { divider } = mount();
    expect(grab(divider)).toBe(false);
    expect(Element.prototype.setPointerCapture).toHaveBeenCalledWith(4);
  });

  it('a drag still works where the pointer cannot be captured', () => {
    Element.prototype.setPointerCapture = vi.fn(() => {
      throw new Error('no capture');
    });

    const { divider, onShare } = mount();
    grab(divider);
    fireEvent.pointerMove(divider, { clientX: 503, pointerId: 4 });
    expect(onShare).toHaveBeenCalled();
  });

  it('only the main button drags', () => {
    const { divider, onGrab } = mount();
    fireEvent.pointerDown(divider, { button: 2, clientX: 303, pointerId: 4 });
    expect(onGrab).not.toHaveBeenCalled();
  });

  it('while dragged, the divider and the panes show it', () => {
    const { divider, onGrab } = mount();
    grab(divider);
    expect(divider).toHaveClass('panes__divider--dragging');
    expect(onGrab).toHaveBeenLastCalledWith(true);
  });

  it('moving the pointer gives the scan the width up to it, keeping the grip', () => {
    const { divider, onShare } = mount();
    grab(divider);
    fireEvent.pointerMove(divider, { clientX: 503, pointerId: 4 });
    expect(onShare).toHaveBeenLastCalledWith(0.5);
  });

  it('releasing remembers the share the scan actually got', async () => {
    const { divider, http } = mount();
    grab(divider);
    fireEvent.pointerUp(divider, { pointerId: 4 });
    await flush();
    expect(saved(http)).toEqual([{ split: 0.4 }]);
  });

  it('releasing ends the drag', () => {
    const { divider, onGrab } = mount();
    grab(divider);
    fireEvent.pointerUp(divider, { pointerId: 4 });
    expect(divider).not.toHaveClass('panes__divider--dragging');
    expect(onGrab).toHaveBeenLastCalledWith(false);
  });

  it('moving after the release changes nothing', () => {
    const { divider, onShare } = mount();
    grab(divider);
    fireEvent.pointerUp(divider, { pointerId: 4 });
    fireEvent.pointerMove(divider, { clientX: 700, pointerId: 4 });
    expect(onShare).not.toHaveBeenCalled();
  });

  it('a cancelled drag ends and remembers the share like a released one', async () => {
    const { divider, http, onGrab } = mount();
    grab(divider);
    fireEvent.pointerCancel(divider, { pointerId: 4 });
    await flush();
    expect(onGrab).toHaveBeenLastCalledWith(false);
    expect(saved(http)).toEqual([{ split: 0.4 }]);
  });

  it('double clicking gives half and half and remembers it', async () => {
    const { divider, onShare, http } = mount();
    fireEvent.dblClick(divider);
    await flush();
    expect(onShare).toHaveBeenCalledWith(0.5);
    expect(saved(http)).toEqual([{ split: 0.4 }]);
  });

  it('nothing is remembered when the panes have no width', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(rectOf(0, 0));
    const { divider, http } = mount();
    fireEvent.dblClick(divider);
    await flush();
    expect(saved(http)).toEqual([]);
  });

  it('a drag ends with its listeners when the page goes', async () => {
    const { divider, unmount, onGrab } = mount();
    const removed = vi.spyOn(divider, 'removeEventListener');
    grab(divider);

    await act(async () => {
      unmount();
    });

    expect(removed.mock.calls.map(([type]) => type).filter((type) => type !== 'dblclick').sort())
      .toEqual(['pointercancel', 'pointermove', 'pointerup']);

    expect(onGrab).not.toHaveBeenCalledWith(false);
    expect(queryElement('.panes__divider')).toBeNull();
  });
});
