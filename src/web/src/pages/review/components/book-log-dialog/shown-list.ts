import type { BookLogSheet } from '@contexts/book-log';

export interface ShownList {
  readonly commits: boolean;
  readonly count: number;
  readonly selected: number;
  readonly loading: boolean;
  readonly failure: string | null;
  readonly empty: boolean;
}

const shownList = (sheet: BookLogSheet): ShownList => {
  const {
    items, selected, loading, failure, empty,
  } = sheet.opened?.entries ?? sheet.commits;

  return {
    commits: sheet.opened === null, count: items.length, selected, loading, failure, empty,
  };
};

export default shownList;
