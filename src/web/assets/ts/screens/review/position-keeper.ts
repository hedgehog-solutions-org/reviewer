// Where the reviewer stopped: the open book and the selected record are remembered for the
// folder, so that opening it again comes back here. Written a moment after the selection
// settles, and on leaving.
import type ReviewerApi from '../../api/reviewer-api.js';
import type ReviewState from './review-state.js';

export default class PositionKeeper {
  private static readonly SETTLE = 600;

  private timer = 0;

  private sent = '';

  constructor(
    private readonly api: ReviewerApi,
    private readonly state: ReviewState,
  ) {}

  note(): void {
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.send().catch(() => {});
    }, PositionKeeper.SETTLE);
  }

  async send(): Promise<void> {
    window.clearTimeout(this.timer);
    const { entry, record } = this.state;
    if (!entry || !record) return;
    const place = { book: entry.name, record: record.id };
    const key = JSON.stringify(place);
    if (key === this.sent) return;
    this.sent = key;
    try {
      await this.api.savePosition(place);
    } catch {
      // only a convenience
    }
  }

  // A folder was opened (its first place is sent even if it equals the last one sent), or
  // left (nothing more is sent).
  reset(): void {
    window.clearTimeout(this.timer);
    this.sent = '';
  }
}
