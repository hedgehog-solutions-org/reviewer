import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
import { useRef, useState } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { useReview } from '@contexts/review';
import {
  fit, wheelFactor, zoomAt, transformOf,
} from '@pages/review/models/scan-view';
import Scan from '@pages/review/components/scan';
import { reviewingAppState } from '../../../../support/app-state';
import { entry, part, record } from '../../../../support/books';
import fakeHttp, { ok } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import { ReviewProbe, ReviewProviders, press } from '../../../../support/review-probe';
import tipOf from '../../../../support/tips';
import { allElements } from '../../../../support/elements';

const PANE = {
  left: 100, top: 50, width: 800, height: 400,
};

const book = {
  title: 'Births',
  parts: [part('p1', [record('r1'), record('r2', ['x.jpg', 'y.jpg']), record('r3', [])])],
};

const routes = {
  'GET /api/books': ok([entry('a')]),
  'GET /api/books/a': ok({ book, version: 'v1', done: [] }),
};

const Harness = () => {
  const paneRef = useRef<HTMLDivElement>(null);
  const [share, setShare] = useState(0.5);
  const { setScan } = useReview();

  return (
    <>
      <button type="button" onClick={() => setShare(0.6)}>widen</button>
      <button type="button" onClick={() => setScan(5)}>scan 6</button>
      <Scan paneRef={paneRef} share={share} />
    </>
  );
};

const mount = async () => {
  const result = renderApp(
    <ReviewProviders>
      <ReviewProbe />
      <Harness />
    </ReviewProviders>,
    { http: fakeHttp(routes), state: reviewingAppState() },
  );

  await screen.findByText('record: r1');
  const { container } = result;

  return {
    ...result,
    pane: container.querySelector<HTMLElement>('.scan')!,
    image: container.querySelector<HTMLImageElement>('.scan__image')!,
    empty: container.querySelector<HTMLElement>('.scan__empty')!,
    bar: container.querySelector<HTMLElement>('.scan__bar')!,
  };
};

const loaded = (image: HTMLImageElement, width = 400, height = 200) => {
  Object.defineProperty(image, 'naturalWidth', { value: width, configurable: true });
  Object.defineProperty(image, 'naturalHeight', { value: height, configurable: true });
  fireEvent.load(image);
};

const FIT = fit({ width: 400, height: 200 }, PANE);

describe('the scan of the selected record', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      ...PANE, right: 900, bottom: 450, x: PANE.left, y: PANE.top, toJSON: () => ({}),
    });

    Element.prototype.setPointerCapture = vi.fn();
  });

  afterEach(() => vi.restoreAllMocks());

  it('shows the first scan of the record, from the open book', async () => {
    const { image } = await mount();
    expect(image).toHaveAttribute('src', '/scans/a/r1.jpg');
    expect(image).not.toHaveAttribute('hidden');
  });

  it('the scan\'s width is the share the divider gives it', async () => {
    const { pane } = await mount();
    expect(pane).toHaveStyle({ width: '50%' });
  });

  it('shows the scan the person chose among the record\'s scans', async () => {
    const { image, user } = await mount();
    press('select r2');
    expect(image).toHaveAttribute('src', '/scans/a/x.jpg');
    const second = allElements('.scan__page')[1]!;
    expect(tipOf(second)).toBe('y.jpg (Alt+2, or Ctrl+← / Ctrl+→)');
    await user.click(second);
    expect(image).toHaveAttribute('src', '/scans/a/y.jpg');
  });

  it('a record with no scan says so and shows no picture', async () => {
    const { image, empty, bar } = await mount();
    press('select r3');
    expect(empty).not.toHaveAttribute('hidden');
    expect(empty).toHaveTextContent('No scan for this record');
    expect(image).toHaveAttribute('hidden');
    expect(image.getAttribute('src') ?? '').toBe('');
    expect(bar).toHaveAttribute('hidden');
  });

  it('a record with a scan does not say there is none', async () => {
    const { empty } = await mount();
    expect(empty).toHaveAttribute('hidden');
  });

  it('a scan that cannot be loaded is replaced by the same words', async () => {
    const { image, empty } = await mount();
    fireEvent.error(image);
    expect(empty).not.toHaveAttribute('hidden');
    expect(image).toHaveAttribute('hidden');
  });

  it('another scan is tried again after one failed', async () => {
    const { image, empty } = await mount();
    fireEvent.error(image);
    press('select r2');
    expect(empty).toHaveAttribute('hidden');
    expect(image).not.toHaveAttribute('hidden');
  });

  it('a scan that loads after failing is shown', async () => {
    const { image, empty } = await mount();
    fireEvent.error(image);
    loaded(image);
    expect(empty).toHaveAttribute('hidden');
  });

  it('returning to a scan that failed earlier shows it again once it loads', async () => {
    const { image, empty } = await mount();
    fireEvent.error(image);
    press('select r2');
    press('select r1');
    expect(image).toHaveAttribute('src', '/scans/a/r1.jpg');
    loaded(image);
    expect(empty).toHaveAttribute('hidden');
    expect(image).not.toHaveAttribute('hidden');
  });

  it('a scan number past the record\'s scans shows its first scan', async () => {
    const { image } = await mount();
    press('select r2');
    press('scan 6');
    expect(image).toHaveAttribute('src', '/scans/a/x.jpg');
  });

  it('a late failure of a scan that is already on screen is ignored', async () => {
    const { image, empty } = await mount();
    Object.defineProperty(image, 'complete', { value: true, configurable: true });
    loaded(image);
    fireEvent.error(image);
    expect(empty).toHaveAttribute('hidden');
  });

  it('the picture is not asked for again when something else of the review changes', async () => {
    const { image, container } = await mount();
    loaded(image);
    press('select r1');
    expect(container.querySelector('.scan__image')).toBe(image);
    expect(image).toHaveAttribute('src', '/scans/a/r1.jpg');
    expect(image.style.transform).toBe(transformOf(FIT));
  });

  describe('the view', () => {
    it('a loaded scan is fitted whole in the pane', async () => {
      const { image } = await mount();
      loaded(image);
      expect(image.style.transform).toBe('translate(0px, 0px) scale(2)');
    });

    it('a scan of the same size as the last keeps the view the person made', async () => {
      const { image, pane } = await mount();
      loaded(image);
      fireEvent.wheel(pane, { deltaY: -100, clientX: 500, clientY: 250 });
      const zoomed = image.style.transform;
      press('select r2');
      loaded(image);
      expect(image.style.transform).toBe(zoomed);
    });

    it('a scan of another size is fitted afresh', async () => {
      const { image, pane } = await mount();
      loaded(image);
      fireEvent.wheel(pane, { deltaY: -100, clientX: 500, clientY: 250 });
      press('select r2');
      loaded(image, 200, 200);
      expect(image.style.transform).toBe(transformOf(fit({ width: 200, height: 200 }, PANE)));
    });

    it('the wheel zooms about the pointer, in pane coordinates', async () => {
      const { image, pane } = await mount();
      loaded(image);
      fireEvent.wheel(pane, { deltaY: -100, clientX: 500, clientY: 250 });
      const expected = zoomAt(FIT, { x: 400, y: 200 }, wheelFactor(-100));
      expect(image.style.transform).toBe(transformOf(expected));
    });

    it('the wheel does not scroll the page', async () => {
      const { pane } = await mount();
      expect(fireEvent.wheel(pane, { deltaY: 10 })).toBe(false);
    });

    it('the wheel changes nothing while no scan is shown', async () => {
      const { pane, image } = await mount();
      loaded(image);
      press('select r3');
      const before = image.style.transform;
      expect(fireEvent.wheel(pane, { deltaY: -100, clientX: 500, clientY: 250 })).toBe(false);
      expect(image.style.transform).toBe(before);
    });

    it('a double click on the pane fits the scan again', async () => {
      const { image, pane } = await mount();
      loaded(image);
      fireEvent.wheel(pane, { deltaY: -100, clientX: 500, clientY: 250 });
      fireEvent.dblClick(pane);
      expect(image.style.transform).toBe(transformOf(FIT));
    });

    it('a double click on the scan bar does not', async () => {
      const { image, pane, bar } = await mount();
      loaded(image);
      fireEvent.wheel(pane, { deltaY: -100, clientX: 500, clientY: 250 });
      const zoomed = image.style.transform;
      fireEvent.dblClick(bar);
      expect(image.style.transform).toBe(zoomed);
    });

    it('the scan is fitted again when the split changes', async () => {
      const { image, pane } = await mount();
      loaded(image);
      fireEvent.wheel(pane, { deltaY: -100, clientX: 500, clientY: 250 });
      press('widen');
      await waitFor(() => expect(image.style.transform).toBe(transformOf(FIT)));
    });

    it('resizing the window fits the scan again', async () => {
      const { image, pane } = await mount();
      loaded(image);
      fireEvent.wheel(pane, { deltaY: -100, clientX: 500, clientY: 250 });
      fireEvent(window, new Event('resize'));
      expect(image.style.transform).toBe(transformOf(FIT));
    });
  });

  describe('dragging', () => {
    const down = (pane: Element, init: PointerEventInit = {}) => fireEvent.pointerDown(
      pane,
      {
        button: 0, clientX: 300, clientY: 200, pointerId: 1, ...init,
      },
    );

    it('dragging the pane moves the scan with the pointer', async () => {
      const { image, pane } = await mount();
      loaded(image);
      down(pane);
      fireEvent.pointerMove(pane, { clientX: 330, clientY: 190, pointerId: 1 });
      expect(image.style.transform).toBe('translate(30px, -10px) scale(2)');
    });

    it('the pane shows the grabbing hand only while dragged', async () => {
      const { image, pane } = await mount();
      loaded(image);
      down(pane);
      expect(pane).toHaveClass('scan--dragging');
      fireEvent.pointerUp(pane, { pointerId: 1 });
      expect(pane).not.toHaveClass('scan--dragging');
    });

    it('the pointer is captured, and the press does not move the caret in the transcript', async () => {
      const { pane } = await mount();
      expect(down(pane)).toBe(false);
      expect(Element.prototype.setPointerCapture).toHaveBeenCalledWith(1);
    });

    it('moving after the pointer is released does not move the scan', async () => {
      const { image, pane } = await mount();
      loaded(image);
      down(pane);
      fireEvent.pointerUp(pane, { pointerId: 1 });
      fireEvent.pointerMove(pane, { clientX: 400, clientY: 400, pointerId: 1 });
      expect(image.style.transform).toBe(transformOf(FIT));
    });

    it('a cancelled drag ends like a released one', async () => {
      const { image, pane } = await mount();
      loaded(image);
      down(pane);
      fireEvent.pointerCancel(pane, { pointerId: 1 });
      fireEvent.pointerMove(pane, { clientX: 400, clientY: 400, pointerId: 1 });
      expect(image.style.transform).toBe(transformOf(FIT));
    });

    it('only the main button drags', async () => {
      const { pane } = await mount();
      down(pane, { button: 2 });
      expect(pane).not.toHaveClass('scan--dragging');
    });

    it('pressing in the scan bar does not drag', async () => {
      const { pane, bar } = await mount();
      down(bar);
      expect(pane).not.toHaveClass('scan--dragging');
    });

    it('a drag ends with its listeners when the page goes', async () => {
      const { pane, unmount } = await mount();
      const removed = vi.spyOn(pane, 'removeEventListener');
      down(pane);

      await act(async () => {
        unmount();
      });

      expect(removed.mock.calls.map(([type]) => type).filter((type) => type !== 'dblclick').sort())
        .toEqual(['pointercancel', 'pointermove', 'pointerup']);
    });
  });
});
