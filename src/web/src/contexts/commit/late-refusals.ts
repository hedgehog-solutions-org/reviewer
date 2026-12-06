import type CommitChoices from './commit-choices';

class LateRefusals {
  private bookId: string | null = null;

  private readonly messages = new Map<string, string>();

  keep(bookId: string, key: string, message: string): void {
    if (this.bookId !== bookId) {
      this.messages.clear();
    }

    this.bookId = bookId;
    this.messages.set(key, message);
  }

  keepOnly(bookId: string | null): void {
    if (this.bookId !== bookId) {
      this.messages.clear();
    }
  }

  handTo(choices: CommitChoices): void {
    if (this.bookId === choices.bookId) {
      this.messages.forEach((message, key) => choices.cards.fail(key, message));
    }

    this.messages.clear();
  }
}

export default LateRefusals;
