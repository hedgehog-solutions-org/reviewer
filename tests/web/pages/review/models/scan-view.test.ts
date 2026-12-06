import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM, MIN_ZOOM, fit, noView, pan, transformOf, wheelFactor, zoomAt,
} from '@pages/review/models/scan-view';

const image = { width: 400, height: 200 };

describe('the view of a scan', () => {
  it('fitting puts the whole scan in the pane, as large as the pane allows', () => {
    const view = fit(image, { width: 800, height: 800 });
    expect(view.scale).toBe(2);
    expect(view.width).toBe(400);
    expect(view.height).toBe(200);
  });

  it('fitting by the tighter side leaves the scan within the pane on the other', () => {
    expect(fit(image, { width: 200, height: 800 }).scale).toBe(0.5);
  });

  it('fitting centres the scan in the pane', () => {
    const view = fit(image, { width: 800, height: 800 });
    expect(view.x).toBe(0);
    expect(view.y).toBe(200);
  });

  it('fitting may enlarge a small scan', () => {
    expect(fit({ width: 10, height: 10 }, { width: 100, height: 50 }).scale).toBe(5);
  });

  it('zooming keeps the point under the pointer where it is', () => {
    const view = fit(image, { width: 400, height: 200 });
    const zoomed = zoomAt(view, { x: 100, y: 50 }, 2);
    expect(zoomed.scale).toBe(2);
    expect(zoomed.x).toBe(-100);
    expect(zoomed.y).toBe(-50);
  });

  it('zooming about the origin of the pane keeps a scan at the origin where it is', () => {
    const zoomed = zoomAt({
      ...noView, scale: 1, width: 10, height: 10,
    }, { x: 0, y: 0 }, 3);

    expect(zoomed.x).toBe(0);
    expect(zoomed.y).toBe(0);
  });

  it('zooming in stops at eight times the scan\'s size', () => {
    const view = zoomAt({ ...noView, scale: 6 }, { x: 0, y: 0 }, 10);
    expect(view.scale).toBe(MAX_ZOOM);
    expect(MAX_ZOOM).toBe(8);
  });

  it('zooming out stops at a fifth of the scan\'s size', () => {
    const view = zoomAt({ ...noView, scale: 0.4 }, { x: 0, y: 0 }, 0.01);
    expect(view.scale).toBe(MIN_ZOOM);
    expect(MIN_ZOOM).toBe(0.2);
  });

  it('a zoom stopped at the limit moves the point by the factor actually applied', () => {
    const view = {
      ...noView, scale: 4, x: 10, y: 10,
    };

    const zoomed = zoomAt(view, { x: 20, y: 20 }, 100);
    expect(zoomed.x).toBe(20 - 10 * 2);
  });

  it('panning moves the scan by the distance the pointer moved and keeps its size', () => {
    const view = fit(image, { width: 400, height: 200 });
    const moved = pan(view, 30, -5);
    expect(moved).toEqual({ ...view, x: view.x + 30, y: view.y - 5 });
  });

  it('panning is not limited: the scan may leave the pane', () => {
    expect(pan(noView, 5000, -5000).x).toBe(5000);
  });

  it('the wheel zooms in by scrolling up, out by scrolling down, and not at all when still', () => {
    expect(wheelFactor(-100)).toBeGreaterThan(1);
    expect(wheelFactor(100)).toBeLessThan(1);
    expect(wheelFactor(0)).toBe(1);
  });

  it('a wheel step is an exponential of the distance scrolled, at 0.0025 a unit', () => {
    expect(wheelFactor(-40)).toBeCloseTo(Math.exp(0.1), 10);
  });

  it('the picture is placed by moving then scaling, from its top left corner', () => {
    expect(transformOf({
      ...noView, scale: 2, x: 10, y: -4,
    })).toBe('translate(10px, -4px) scale(2)');
  });
});
