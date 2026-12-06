import { describe, expect, it } from 'vitest';

import HeldBooks from '@models/search/held-books';
import answerOf from '../../support/answer-of';

interface Asked { repository: string; books: readonly string[] }

const make = (answers: Record<string, string[]>) => {
  const asked: Asked[] = [];
  let changed = 0;
  const pending: (() => void)[] = [];

  const held = new HeldBooks((repository, books) => {
    asked.push({ repository, books });

    return new Promise((resolve) => {
      const found = answers[repository]?.filter((b) => books.includes(b)) ?? [];
      pending.push(() => resolve(answerOf(200, { held: found })));
    });
  }, () => {
    changed += 1;
  });

  const settle = async (): Promise<void> => {
    pending.splice(0).forEach((resolve) => resolve());

    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
  };

  return {
    held, asked, settle, changed: () => changed,
  };
};

describe('HeldBooks', () => {
  it('each book is asked about once, and is held only once the answer says so', async () => {
    const {
      held, asked, settle, changed,
    } = make({ r1: ['b1'] });

    held.look('r1', ['b1', 'b2']);
    expect(held.has('b1')).toBe(false);
    await settle();
    expect(held.has('b1')).toBe(true);
    expect(held.has('b2')).toBe(false);
    expect(changed()).toBe(1);
    held.look('r1', ['b1', 'b2', 'b3']);
    expect(asked.map((a) => a.books)).toEqual([['b1', 'b2'], ['b3']]);
    held.look('r1', ['b1']);
    expect(asked.length).toBe(2);
  });

  it('another repository starts afresh, and an answer for the one before is dropped', async () => {
    const { held, settle } = make({ r1: ['b1'], r2: ['b2'] });
    held.look('r1', ['b1']);
    held.look('r2', ['b2']);
    await settle();
    expect(held.has('b1')).toBe(false);
    expect(held.has('b2')).toBe(true);
  });

  it('after a refusal or no answer nothing is held and the books are asked about again', async () => {
    const asked: string[][] = [];

    const held = new HeldBooks((_, books) => {
      asked.push([...books]);

      return asked.length === 1 ? Promise.reject(new Error('gone')) : Promise.resolve(answerOf(400, { error: 'no' }));
    }, () => {});

    held.look('r1', ['b1']);

    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });

    held.look('r1', ['b1']);

    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });

    expect(held.has('b1')).toBe(false);
    expect(asked.length).toBe(2);
  });

  it('a book named twice in one list is asked about once', async () => {
    const { held, asked, settle } = make({ r1: ['b1'] });
    held.look('r1', ['b1', 'b1']);
    await settle();
    expect(asked.map((a) => a.books)).toEqual([['b1']]);
    expect(held.has('b1')).toBe(true);
  });
});
