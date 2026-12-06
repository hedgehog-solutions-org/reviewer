import type { Part } from '@typings/book';

class RecordNumber {
  static of(parts: readonly Part[], id: string): string | null {
    const found = parts.flatMap((part) => part.records).find((record) => record.id === id);

    return found?.no || null;
  }
}

export default RecordNumber;
