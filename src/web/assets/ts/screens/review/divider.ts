// The divider between the scan and the transcript. The share of the width it gives the
// scan is remembered in the settings.
import type ReviewerApi from '../../api/reviewer-api.js';
import type ReviewElements from './review-elements.js';
import type ScanViewer from './scan-viewer.js';

export default class Divider {
  private static readonly HALF = 0.5;

  constructor(
    private readonly els: ReviewElements,
    private readonly api: ReviewerApi,
    private readonly scan: ScanViewer,
  ) {}

  bind(): void {
    this.els.divider.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    this.els.divider.addEventListener('dblclick', () => {
      this.setSplit(Divider.HALF);
      this.save();
    });
  }

  // `share` is the part of the width given to the scan. The style sheet keeps both panes
  // usable (min-width, max-width) whatever share is asked for, also when the window shrinks.
  setSplit(share: number): void {
    this.els.scanPane.style.width = `${Math.min(0.9, Math.max(0.1, share)) * 100}%`;
    if (!this.els.review.hidden) this.scan.fitShown();
  }

  // What the panes actually got, after the limits: this is what is remembered.
  private get split(): number {
    const scan = this.els.scanPane.getBoundingClientRect().width;
    return scan / this.els.panes.getBoundingClientRect().width;
  }

  private save(): void {
    const split = Math.round(this.split * 1000) / 1000;
    if (split > 0 && split < 1) this.api.saveSettings({ split }).catch(() => {});
  }

  private onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    event.preventDefault(); // keep the caret where it is in the transcript
    const { divider, panes } = this.els;
    const box = panes.getBoundingClientRect();
    const grip = event.clientX - divider.getBoundingClientRect().left;
    try {
      divider.setPointerCapture(event.pointerId);
    } catch {
      // the drag still works over the divider
    }
    divider.classList.add('panes__divider--dragging');
    panes.classList.add('panes--resizing');
    const move = (moved: PointerEvent): void => {
      this.setSplit((moved.clientX - grip - box.left) / box.width);
    };
    const up = (): void => {
      divider.classList.remove('panes__divider--dragging');
      panes.classList.remove('panes--resizing');
      divider.removeEventListener('pointermove', move);
      divider.removeEventListener('pointerup', up);
      divider.removeEventListener('pointercancel', up);
      this.save();
    };
    divider.addEventListener('pointermove', move);
    divider.addEventListener('pointerup', up);
    divider.addEventListener('pointercancel', up);
  }
}
