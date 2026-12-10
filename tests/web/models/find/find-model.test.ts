import { describe, expect, it } from 'vitest';
import BookDocument from '@domain/book';
import Direction from '@domain/direction';
import FindModel from '@models/find/find-model';
import { valuesOf } from '@models/issue-slots';
import { registers } from '../../support/registers';

const NAME = 'fields.name';

const values = () => valuesOf(new BookDocument(registers()), () => undefined);

const read = () => FindModel.read(values());

const found = (query: string) => FindModel.matches(read(), query)
  .map((match) => [match.record, match.key, match.start, match.end]);

describe('finding a text in a book', () => {
  it('finds it in every value, record after record, in the order the card shows them', () => {
    expect(found('1')).toEqual([[0, 'no', 0, 1]]);
    expect(found('an')).toEqual([[0, 'date', 3, 5], [0, NAME, 2, 4]]);
  });

  it('finds it whatever the case of the letters', () => {
    expect(found('PETR')).toEqual([[0, NAME, 5, 9], [0, 'fields.father', 0, 4]]);
  });

  it('reads a value as the page shows it: across a doubt mark, and not by its signs', () => {
    expect(found('ivan p')).toEqual([[0, NAME, 0, 6]]);
    expect(found('__')).toEqual([]);
    expect(found('~~')).toEqual([]);
    expect(found('unreadable')).toEqual([[2, NAME, 7, 17]]);
  });

  it('finds every place in a value, one after the other and never one over the other', () => {
    expect(FindModel.ranges('aaaa banana', 'aa')).toEqual([{ start: 0, end: 2 }, { start: 2, end: 4 }]);
    expect(FindModel.ranges('banana', 'ana')).toEqual([{ start: 1, end: 4 }]);
  });

  it('numbers the places of one value from its first', () => {
    const [first, second] = FindModel.matches(FindModel.read([{ record: 4, key: NAME, text: 'Anna' }]), 'n');
    expect([first?.nth, second?.nth]).toEqual([0, 1]);
  });

  it('finds nothing for no text', () => {
    expect(found('')).toEqual([]);
    expect(FindModel.ranges('Ivan', '')).toEqual([]);
  });

  it('keeps the place of a letter that grows when made small', () => {
    expect(FindModel.ranges('İvan Koval', 'Koval')).toEqual([{ start: 5, end: 10 }]);
  });

  it('starts from the first place at or after the record the person is at', () => {
    const matches = FindModel.matches(read(), 'a');
    const at = FindModel.from(matches, { record: 1, value: -1, start: 0 });
    expect(matches[at]).toMatchObject({ record: 1, key: NAME, start: 4 });
  });

  it('stays on the match it is at while that still matches', () => {
    const matches = FindModel.matches(read(), 'a');
    const third = matches[2]!;
    expect(FindModel.from(matches, FindModel.anchorOf(third))).toBe(2);
  });

  it('starts again from the first match when none is left after the record', () => {
    const matches = FindModel.matches(read(), 'Petro');
    expect(FindModel.from(matches, { record: 2, value: -1, start: 0 })).toBe(0);
    expect(FindModel.from([], { record: 0, value: -1, start: 0 })).toBe(-1);
  });

  it('goes round: after the last match the first, before the first the last', () => {
    expect(FindModel.step(2, 3, Direction.Forward)).toBe(0);
    expect(FindModel.step(0, 3, Direction.Back)).toBe(2);
    expect(FindModel.step(0, 3, Direction.Forward)).toBe(1);
    expect(FindModel.step(-1, 0, Direction.Forward)).toBe(-1);
  });

  it('takes the selected words as the text to find, but not several lines or a long passage', () => {
    expect(FindModel.seed('  Koval ')).toBe('Koval');
    expect(FindModel.seed('Ivan\nPetro')).toBe('');
    expect(FindModel.seed('x'.repeat(FindModel.MAX_QUERY + 1))).toBe('');
  });
});
