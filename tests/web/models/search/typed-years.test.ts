import { describe, expect, it } from 'vitest';

import TypedYears, { YearsProblem } from '@models/search/typed-years';

const read = (years: TypedYears) => [
  years.yearFrom, years.yearTo, years.fromWrong, years.toWrong, years.problem,
];

describe('TypedYears', () => {
  it('asks for the years typed, either or both, and nothing is wrong with fields left empty', () => {
    expect(read(new TypedYears('1840', ' 1900 '))).toEqual([1840, 1900, false, false, null]);
    expect(read(new TypedYears('', '1900'))).toEqual([null, 1900, false, false, null]);
    expect(read(new TypedYears('', ''))).toEqual([null, null, false, false, null]);
  });

  it('a text that is no year from 1 to 9999 is wrong in its own field, and asks for no year there', () => {
    expect(read(new TypedYears('18x', '1900'))).toEqual([null, 1900, true, false, YearsProblem.NotAYear]);
    expect(read(new TypedYears('1840', '0'))).toEqual([1840, null, false, true, YearsProblem.NotAYear]);
  });

  it('From after To is wrong in both fields, and asks for no year at all', () => {
    expect(read(new TypedYears('1900', '1800'))).toEqual([null, null, true, true, YearsProblem.Reversed]);
    expect(read(new TypedYears('1900', '1900'))).toEqual([1900, 1900, false, false, null]);
  });
});
