import type { ValueHandle } from '@contexts/editing/value-handle';

class FakeHandle implements ValueHandle {
  typed: string;

  saved: string;

  hasFocus = false;

  reverts = 0;

  focusedAtEnd = 0;

  readonly bookId = 'a';

  constructor(
    readonly recordIndex: number,
    readonly key: string,
    saved: string,
    typed = saved,
    readonly recordId = `r${recordIndex + 1}`,
  ) {
    this.saved = saved;
    this.typed = typed;
  }

  get changed(): boolean {
    return this.typed !== this.saved;
  }

  get focused(): boolean {
    return this.hasFocus;
  }

  text(): string {
    return this.typed;
  }

  savedText(): string {
    return this.saved;
  }

  focusAtEnd(): void {
    this.hasFocus = true;
    this.focusedAtEnd += 1;
  }

  revert(): void {
    this.typed = this.saved;
    this.reverts += 1;
  }

  write(text: string): void {
    this.typed = text;
  }

  markSaved(text: string): void {
    this.saved = text;
  }
}

export default FakeHandle;
