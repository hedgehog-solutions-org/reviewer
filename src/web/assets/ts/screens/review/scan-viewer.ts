// The scan of the selected record: which of its scans is shown, and the pan and zoom.
import ReviewerApi from '../../api/reviewer-api.js';
import type Direction from '../../core/direction.js';
import Dom from '../../core/dom.js';
import type { Translator } from '../../i18n/translator.js';
import type ReviewElements from './review-elements.js';
import type ReviewState from './review-state.js';

interface View {
  scale: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export default class ScanViewer {
  private static readonly MIN_ZOOM = 0.2;

  private static readonly MAX_ZOOM = 8;

  private static readonly WHEEL_SPEED = 0.0025;

  private readonly view: View = {
    scale: 1, x: 0, y: 0, width: 0, height: 0,
  };

  private failed = false;

  constructor(
    private readonly els: ReviewElements,
    private readonly state: ReviewState,
    private readonly i18n: Translator,
  ) {}

  bind(): void {
    const { els } = this;
    els.scan.addEventListener('load', () => this.onLoad());
    els.scan.addEventListener('error', () => this.onError());
    els.scanPane.addEventListener('wheel', (event) => this.onWheel(event), { passive: false });
    els.scanPane.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    els.scanPane.addEventListener('dblclick', (event) => {
      if (!Dom.closest(event, '.scan__bar')) this.fitShown();
    });
    window.addEventListener('resize', () => {
      if (!els.review.hidden) this.fitShown();
    });
  }

  // The whole scan in the pane, centred.
  fit(): void {
    const pane = this.els.scanPane.getBoundingClientRect();
    const { view } = this;
    view.scale = Math.min(pane.width / view.width, pane.height / view.height);
    view.x = (pane.width - view.width * view.scale) / 2;
    view.y = (pane.height - view.height * view.scale) / 2;
    this.apply();
  }

  fitShown(): void {
    if (this.els.scanShown) this.fit();
  }

  show(): void {
    const { els, state } = this;
    const scans = state.record?.scans ?? [];
    if (state.scanIndex >= scans.length) state.scanIndex = 0;
    els.scanBar.replaceChildren();
    els.scanBar.hidden = scans.length === 0;
    const scan = scans[state.scanIndex];
    if (scan === undefined) {
      els.scan.hidden = true;
      els.scan.removeAttribute('src');
      els.noScan.hidden = false;
      return;
    }
    if (scans.length > 1) els.scanBar.append(...scans.map((id, i) => this.pageButton(id, i)));
    els.scanBar.append(Dom.make('span', 'scan__id', scan));
    const src = ReviewerApi.scanUrl(state.bookId, scan);
    if (els.scan.getAttribute('src') !== src) {
      this.failed = false;
      els.scan.src = src;
    }
    els.scan.hidden = this.failed;
    els.noScan.hidden = !this.failed;
  }

  // The i-th scan of the selected record, if it has one.
  hasScan(i: number): boolean {
    return i >= 0 && i < (this.state.record?.scans.length ?? 0);
  }

  showScan(i: number): void {
    if (!this.hasScan(i)) return;
    this.state.scanIndex = i;
    this.show();
  }

  // The previous or next scan of the record. It stops at the first and the last one and
  // never moves to another record.
  step(direction: Direction): void {
    this.showScan(this.state.scanIndex + direction);
  }

  // Zoom around the middle of the pane.
  zoomBy(factor: number): void {
    if (!this.els.scanShown) return;
    const pane = this.els.scanPane.getBoundingClientRect();
    this.zoomAt(pane.width / 2, pane.height / 2, factor);
  }

  private pageButton(id: string, i: number): HTMLButtonElement {
    const button = Dom.make('button', 'scan__page', String(i + 1));
    button.type = 'button';
    button.title = this.i18n.t('scanTitle', { id, n: i + 1 });
    button.classList.toggle('scan__page--on', i === this.state.scanIndex);
    button.addEventListener('click', () => this.showScan(i));
    return button;
  }

  private apply(): void {
    const { x, y, scale } = this.view;
    this.els.scan.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  }

  // Zoom by `factor`, keeping the point (px, py) of the pane where it is.
  private zoomAt(px: number, py: number, factor: number): void {
    const { view } = this;
    const scale = Math.min(ScanViewer.MAX_ZOOM, Math.max(ScanViewer.MIN_ZOOM, view.scale * factor));
    view.x = px - (px - view.x) * (scale / view.scale);
    view.y = py - (py - view.y) * (scale / view.scale);
    view.scale = scale;
    this.apply();
  }

  private onLoad(): void {
    const { els, view } = this;
    const same = els.scan.naturalWidth === view.width && els.scan.naturalHeight === view.height;
    view.width = els.scan.naturalWidth;
    view.height = els.scan.naturalHeight;
    this.failed = false;
    els.scan.hidden = false;
    els.noScan.hidden = true;
    if (same) this.apply();
    else this.fit();
  }

  private onError(): void {
    const { els } = this;
    // Taking the image away (leaving a folder) can report an error late, after the next
    // scan is already asked for or shown: that one is not about the scan on screen.
    if (!els.scan.getAttribute('src') || (els.scan.complete && els.scan.naturalWidth > 0)) return;
    this.failed = true;
    els.scan.hidden = true;
    els.noScan.hidden = false;
  }

  private onWheel(event: WheelEvent): void {
    event.preventDefault();
    if (!this.els.scanShown) return;
    const pane = this.els.scanPane.getBoundingClientRect();
    const factor = Math.exp(-event.deltaY * ScanViewer.WHEEL_SPEED);
    this.zoomAt(event.clientX - pane.left, event.clientY - pane.top, factor);
  }

  private onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 || Dom.closest(event, '.scan__bar')) return;
    event.preventDefault(); // keep the caret where it is in the transcript
    const { view } = this;
    const pane = this.els.scanPane;
    const start = { x: event.clientX - view.x, y: event.clientY - view.y };
    pane.classList.add('scan--dragging');
    pane.setPointerCapture(event.pointerId);
    const move = (moved: PointerEvent): void => {
      view.x = moved.clientX - start.x;
      view.y = moved.clientY - start.y;
      this.apply();
    };
    const up = (): void => {
      pane.classList.remove('scan--dragging');
      pane.removeEventListener('pointermove', move);
      pane.removeEventListener('pointerup', up);
      pane.removeEventListener('pointercancel', up);
    };
    pane.addEventListener('pointermove', move);
    pane.addEventListener('pointerup', up);
    pane.addEventListener('pointercancel', up);
  }
}
