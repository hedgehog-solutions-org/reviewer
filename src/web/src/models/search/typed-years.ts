import SearchAsk from '@domain/search';

export enum YearsProblem {
  NotAYear = 'not-a-year',
  Reversed = 'reversed',
}

// WHY: the two year fields as typed: the years they ask for, and what is wrong with what is typed.
class TypedYears {
  readonly yearFrom: number | null;

  readonly yearTo: number | null;

  readonly fromWrong: boolean;

  readonly toWrong: boolean;

  readonly problem: YearsProblem | null;

  constructor(from: string, to: string) {
    const fromYear = SearchAsk.year(from);
    const toYear = SearchAsk.year(to);
    const fromNotYear = from.trim() !== '' && fromYear === null;
    const toNotYear = to.trim() !== '' && toYear === null;
    // WHY: From after To finds nothing: the years are not asked until one of them is put right.
    const reversed = fromYear !== null && toYear !== null && fromYear > toYear;

    this.yearFrom = reversed ? null : fromYear;
    this.yearTo = reversed ? null : toYear;
    this.fromWrong = fromNotYear || reversed;
    this.toWrong = toNotYear || reversed;
    this.problem = TypedYears.problemOf(fromNotYear || toNotYear, reversed);
  }

  private static problemOf(notYear: boolean, reversed: boolean): YearsProblem | null {
    if (notYear) {
      return YearsProblem.NotAYear;
    }

    return reversed ? YearsProblem.Reversed : null;
  }
}

export default TypedYears;
