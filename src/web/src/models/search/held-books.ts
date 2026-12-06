import type { HeldAnswer } from '@typings/repository';

export interface HeldReply {
  readonly ok: boolean;
  readonly data: HeldAnswer;
}

export type HeldAsker = (
  repository: string,
  books: readonly string[],
) => Promise<HeldReply>;

class HeldBooks {
  private repository: string | null = null;

  private readonly asked = new Set<string>();

  private readonly held = new Set<string>();

  constructor(
    private readonly ask: HeldAsker,
    private readonly changed: () => void,
  ) {}

  look(repository: string, books: readonly string[]): void {
    if (repository !== this.repository) {
      this.repository = repository;
      this.asked.clear();
      this.held.clear();
    }

    const fresh = [...new Set(books)].filter((book) => !this.asked.has(book));

    if (fresh.length === 0) {
      return;
    }

    fresh.forEach((book) => this.asked.add(book));

    const forget = (): void => {
      if (this.repository === repository) {
        fresh.forEach((book) => this.asked.delete(book));
      }
    };

    this.ask(repository, fresh).then((answer) => {
      if (this.repository !== repository) {
        return;
      }

      if (!answer.ok || !Array.isArray(answer.data.held)) {
        forget();

        return;
      }

      answer.data.held.forEach((book) => {
        if (fresh.includes(book)) {
          this.held.add(book);
        }
      });

      this.changed();
    }, forget);
  }

  has(book: string): boolean {
    return this.held.has(book);
  }
}

export default HeldBooks;
