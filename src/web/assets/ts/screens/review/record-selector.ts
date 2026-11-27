// Which record is selected: it is framed, its scan is shown, and it is remembered.
import type BookRenderer from './book-renderer.js';
import type PositionKeeper from './position-keeper.js';
import type ReviewElements from './review-elements.js';
import type ReviewState from './review-state.js';
import type ScanViewer from './scan-viewer.js';

export default class RecordSelector {
  constructor(
    private readonly els: ReviewElements,
    private readonly state: ReviewState,
    private readonly renderer: BookRenderer,
    private readonly position: PositionKeeper,
    private readonly scan: ScanViewer,
  ) {}

  // `reveal` unfolds the record's part; only opening a book afresh leaves it folded.
  select(index: number, reveal = true): void {
    const { state } = this;
    if (!state.document || index < 0 || index >= state.document.entries.length) {
      this.scan.show();
      return;
    }
    if (reveal) this.renderer.revealRecord(index);
    if (index === state.recordIndex) return;
    state.recordIndex = index;
    this.position.note();
    state.scanIndex = 0;
    this.els.recordCards().forEach((card) => card.setSelected(card.index === index));
    this.scan.show();
  }
}
