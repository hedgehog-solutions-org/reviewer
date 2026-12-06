export interface CardState {
  readonly busy: boolean;
  readonly error: string | null;
  readonly expanded: boolean;
  readonly confirming: boolean;
  readonly removing: boolean;
}

export interface Orphan {
  readonly key: string;
  readonly message: string;
}

class CommitDialogState {
  private readonly errors = new Map<string, string>();

  private readonly expanded = new Set<string>();

  private acting: string | null = null;

  private asking: string | null = null;

  private askingRemove = false;

  get actingKey(): string | null {
    return this.acting;
  }

  begin(key: string, running: boolean): boolean {
    if (running || this.acting !== null) {
      return false;
    }

    this.acting = key;
    this.asking = null;
    this.errors.delete(key);

    return true;
  }

  confirm(key: string, remove = false): void {
    this.errors.delete(key);
    this.asking = key;
    this.askingRemove = remove;
  }

  cancel(key: string): void {
    if (this.asking === key) {
      this.asking = null;
    }
  }

  end(): void {
    this.acting = null;
  }

  card(key: string, running: boolean): CardState {
    return {
      busy: running || this.acting !== null,
      error: this.errors.get(key) ?? null,
      expanded: this.expanded.has(key),
      confirming: this.asking === key && !this.askingRemove,
      removing: this.asking === key && this.askingRemove,
    };
  }

  fail(key: string, message: string): void {
    this.errors.set(key, message);
  }

  toggle(key: string): void {
    if (this.expanded.has(key)) {
      this.expanded.delete(key);
    } else {
      this.expanded.add(key);
    }
  }

  orphans(keys: readonly string[]): Orphan[] {
    const drawn = new Set(keys);

    return Array.from(this.errors).filter(([key]) => !drawn.has(key))
      .map(([key, message]) => ({ key, message }));
  }

  closed(): void {
    this.asking = null;
    this.errors.clear();
    this.expanded.clear();
  }
}

export default CommitDialogState;
