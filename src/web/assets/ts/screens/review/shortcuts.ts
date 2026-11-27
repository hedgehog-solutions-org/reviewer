// The review screen's keyboard shortcuts. Listened for before anything else on the page,
// so that they work wherever the caret is.
import Direction from '../../core/direction.js';
import type IssueNavigator from './issue-navigator.js';
import type ReviewElements from './review-elements.js';
import type ReviewState from './review-state.js';
import type ScanViewer from './scan-viewer.js';

type Action = () => unknown;

export default class Shortcuts {
  private static readonly ZOOM_OUT = 0.8;

  private static readonly ZOOM_IN = 1.25;

  constructor(
    private readonly els: ReviewElements,
    private readonly state: ReviewState,
    private readonly issues: IssueNavigator,
    private readonly scan: ScanViewer,
  ) {}

  bind(): void {
    document.addEventListener('keydown', (event) => this.onKeyDown(event), true);
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (this.els.review.hidden || this.state.leaving) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const action = this.scanKey(event); // a held key repeats
      if (action) {
        event.preventDefault();
        action();
      }
      return;
    }
    const action = this.reviewKey(event);
    if (action) {
      event.preventDefault();
      if (!event.repeat) action(); // a held key must not dismiss issue after issue
    }
  }

  // Ctrl/Cmd with: ← → the record's scans, - + zoom, 0 fit.
  private scanKey(event: KeyboardEvent): Action | null {
    const { scan } = this;
    const { code, key, shiftKey } = event;
    if (code === 'ArrowLeft' && !shiftKey) return () => scan.step(Direction.Back);
    if (code === 'ArrowRight' && !shiftKey) return () => scan.step(Direction.Forward);
    // By the character first, so that + and - work where a layout puts them on other keys.
    if (key === '-' || key === '_' || code === 'NumpadSubtract') {
      return () => scan.zoomBy(Shortcuts.ZOOM_OUT);
    }
    if (key === '+' || key === '=' || code === 'NumpadAdd') {
      return () => scan.zoomBy(Shortcuts.ZOOM_IN);
    }
    if (code === 'Minus') return () => scan.zoomBy(Shortcuts.ZOOM_OUT);
    if (code === 'Equal') return () => scan.zoomBy(Shortcuts.ZOOM_IN);
    if (code === 'Digit0' || code === 'Numpad0') return () => scan.fitShown();
    return null;
  }

  // F7 and Alt with: ↑ ↓ issues, [ ] books, Enter dismiss, 1-9 a scan of the record.
  private reviewKey(event: KeyboardEvent): Action | null {
    const { issues } = this;
    if (event.key === 'F7') {
      return () => issues.gotoIssue(event.shiftKey ? Direction.Back : Direction.Forward);
    }
    if (!event.altKey || event.metaKey || event.ctrlKey) return null;
    switch (event.code) {
      case 'ArrowDown': return () => issues.gotoIssue(Direction.Forward);
      case 'ArrowUp': return () => issues.gotoIssue(Direction.Back);
      case 'BracketRight': return () => issues.gotoBook(Direction.Forward);
      case 'BracketLeft': return () => issues.gotoBook(Direction.Back);
      case 'Enter': return () => issues.dismiss();
      default: break;
    }
    const digit = /^Digit([1-9])$/.exec(event.code);
    const scan = digit ? Number(digit[1]) - 1 : -1;
    return this.scan.hasScan(scan) ? () => this.scan.showScan(scan) : null;
  }
}
