import BookLogModel from '@models/history/book-log-model';

export interface ListState<T> {
  readonly items: readonly T[];
  readonly selected: number;
  readonly loading: boolean;
  readonly failure: string | null;
  readonly empty: boolean;
}

class LogListing<T> {
  private items: readonly T[] = [];

  private next: string | null = null;

  private loaded = false;

  private selected = -1;

  private busy = false;

  private failure: string | null = null;

  get cursor(): string | null {
    return this.next;
  }

  get wanted(): boolean {
    if (this.busy || this.failure !== null) {
      return false;
    }

    return !this.loaded || this.next !== null;
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  get isBusy(): boolean {
    return this.busy;
  }

  get selectedItem(): T | undefined {
    return this.items[this.selected];
  }

  ask(): string | null {
    this.busy = true;

    return this.next;
  }

  fail(failure: string): void {
    this.busy = false;
    this.failure = failure;
  }

  retry(): void {
    this.failure = null;
  }

  add(page: readonly T[], next: string | null, asked: string | null): void {
    this.busy = false;
    this.items = [...this.items, ...page];
    this.next = BookLogModel.nextAfter(page.length, next, asked);
    this.loaded = true;

    if (this.selected === -1 && this.items.length > 0) {
      this.selected = 0;
    }
  }

  select(index: number): void {
    if (index >= 0 && index < this.items.length) {
      this.selected = index;
    }
  }

  state(): ListState<T> {
    return {
      items: this.items,
      selected: this.selected,
      loading: this.busy,
      failure: this.failure,
      empty: this.loaded && this.items.length === 0 && this.next === null,
    };
  }
}

export default LogListing;
