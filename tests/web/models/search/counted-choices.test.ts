import { describe, expect, it } from 'vitest';

import CountedChoices, { type CountedChoice } from '@models/search/counted-choices';
import deferred, { type Deferred } from '../../support/deferred';

type Answer = readonly CountedChoice[] | null;

const manualTimer = () => {
  let pending: (() => void) | null = null;

  return {
    set(_ms: number, run: () => void): void {
      pending = run;
    },
    clear(): void {
      pending = null;
    },
    fire(): void {
      const due = pending;
      pending = null;
      due?.();
    },
  };
};

const settled = () => new Promise((done) => {
  setTimeout(done, 0);
});

// WHY: a place that is asked for its list; each asking waits for the answer the test gives it.
const placeAsked = () => {
  const asked: { text: string; answer: Deferred<Answer> }[] = [];

  const ask = (text: string) => {
    const answer = deferred<Answer>();
    asked.push({ text, answer });

    return answer.promise;
  };

  return { asked, ask };
};

const setUp = (limit: number | null = CountedChoices.PLACES) => {
  const timer = manualTimer();
  let drawn = 0;

  const model = new CountedChoices(limit, timer, () => {
    drawn += 1;
  });

  return { model, timer, drawn: () => drawn };
};

const names = (model: CountedChoices) => model.choices.map((one) => [one.name, one.books]);

describe('CountedChoices', () => {
  it('asks every place at once with no text, and merges equal texts, adding their books, the most first', async () => {
    const { model } = setUp();
    const one = placeAsked();
    const two = placeAsked();
    model.open([one.ask, two.ask]);
    expect([one.asked[0]?.text, two.asked[0]?.text, model.loading]).toEqual(['', '', true]);
    one.asked[0]?.answer.resolve([{ name: 'Гатне', books: 2 }, { name: 'Фастів', books: 1 }]);
    two.asked[0]?.answer.resolve([{ name: 'Фастів', books: 4 }, { name: 'Вербівка', books: 2 }]);
    await settled();
    expect(names(model)).toEqual([['Фастів', 5], ['Вербівка', 2], ['Гатне', 2]]);
    expect(model.loading).toBe(false);
  });

  it('keeps at most as many as it is made for', () => {
    const lists = [Array.from({ length: 15 }, (_, at) => ({ name: `a${at}`, books: 1 }))];
    lists.push(Array.from({ length: 15 }, (_, at) => ({ name: `b${at}`, books: 2 })));
    expect(CountedChoices.merged(lists, CountedChoices.PLACES)).toHaveLength(20);
    expect(CountedChoices.merged(lists, null)).toHaveLength(30);
  });

  it('leaves out a place that refuses or does not answer, and says nothing of it', async () => {
    const { model } = setUp();
    const refused = async (): Promise<Answer> => null;
    const silent = (): Promise<Answer> => Promise.reject(new Error('down'));
    const answered = async (): Promise<Answer> => [{ name: 'Гатне', books: 1 }];
    model.open([refused, silent, answered]);
    await settled();
    expect([names(model), model.loading]).toEqual([[['Гатне', 1]], false]);
  });

  it('asks again with what is typed once the keys rest, and drops an answer to an older text', async () => {
    const { model, timer } = setUp();
    const place = placeAsked();
    model.open([place.ask]);
    model.type('Дом');
    expect(model.text).toBe('Дом');
    expect(place.asked).toHaveLength(1);
    timer.fire();
    expect(place.asked[1]?.text).toBe('Дом');
    place.asked[1]?.answer.resolve([{ name: 'Домоткань', books: 3 }]);
    place.asked[0]?.answer.resolve([{ name: 'Гатне', books: 9 }]);
    await settled();
    expect(names(model)).toEqual([['Домоткань', 3]]);
  });

  it('marks its choices with the text they were asked for, not with one typed since', async () => {
    const { model, timer } = setUp();
    const place = placeAsked();
    model.open([place.ask]);
    model.type('Дом');
    timer.fire();
    place.asked[1]?.answer.resolve([{ name: 'Домоткань', books: 3 }]);
    await settled();
    model.type('Гат');
    timer.fire();
    expect([model.text, model.terms, names(model)]).toEqual(['Гат', 'Дом', [['Домоткань', 3]]]);
    place.asked[2]?.answer.resolve([{ name: 'Гатне', books: 1 }]);
    await settled();
    expect([model.terms, names(model)]).toEqual(['Гат', [['Гатне', 1]]]);
  });

  it('closed, it takes no late answer and asks nothing for what was typed', async () => {
    const { model, timer, drawn } = setUp();
    const place = placeAsked();
    model.open([place.ask]);
    model.type('Дом');
    model.close();
    const before = drawn();
    timer.fire();
    place.asked[0]?.answer.resolve([{ name: 'Гатне', books: 9 }]);
    await settled();
    expect([place.asked.length, model.choices, drawn()]).toEqual([1, [], before]);
  });
});
