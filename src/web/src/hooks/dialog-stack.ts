export interface StackEntry {
  root: () => HTMLElement | null;
  cancel(): void;
  forceCancel(): void;
  cycle(event: KeyboardEvent): void;
  key?(event: KeyboardEvent): void;
}

type JoinListener = (root: HTMLElement | null) => void;

const RESERVED_MS = 1000;

class DialogStack {
  private readonly open: StackEntry[] = [];

  private readonly joinListeners = new Set<JoinListener>();

  private reservation: number | null = null;

  private reservations = 0;

  // WHY: a dialog asked to open counts from that moment, before it has drawn itself and joined.
  get anyShown(): boolean {
    return this.open.length > 0 || this.reservation !== null;
  }

  openIfFree(open: () => void): boolean {
    if (this.anyShown) {
      return false;
    }

    this.reservations += 1;
    const mine = this.reservations;
    this.reservation = mine;

    // WHY: an opening that drew no dialog after all must not keep every other one out.
    window.setTimeout(() => {
      if (this.reservation === mine) {
        this.reservation = null;
      }
    }, RESERVED_MS);

    open();

    return true;
  }

  join(entry: StackEntry): () => void {
    if (this.open.length === 0) {
      window.addEventListener('keydown', this.onKey, true);
    }

    this.open.push(entry);
    this.reservation = null;
    this.joinListeners.forEach((listener) => listener(entry.root()));

    return () => this.leave(entry);
  }

  onJoin(listener: JoinListener): () => void {
    this.joinListeners.add(listener);

    return () => {
      this.joinListeners.delete(listener);
    };
  }

  cancelAll(): void {
    [...this.open].reverse().forEach((entry) => entry.forceCancel());
  }

  private leave(entry: StackEntry): void {
    const at = this.open.indexOf(entry);

    if (at < 0) {
      return;
    }

    this.open.splice(at, 1);

    if (this.open.length === 0) {
      window.removeEventListener('keydown', this.onKey, true);
    }
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    const top = this.open[this.open.length - 1];

    if (!top) {
      return;
    }

    event.stopPropagation();

    if (event.key === 'Escape') {
      event.preventDefault();
      top.cancel();

      return;
    }

    if (event.key === 'Tab') {
      top.cycle(event);

      return;
    }

    const root = top.root();

    if (event.target instanceof Node && root?.contains(event.target)) {
      top.key?.(event);
    } else {
      event.preventDefault();
    }
  };
}

const dialogStack = new DialogStack();

export default dialogStack;
