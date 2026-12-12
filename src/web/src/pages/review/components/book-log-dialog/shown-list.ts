import type { BookLogSheet } from '@contexts/book-log';

export interface ShownList {
  readonly commits: boolean;
  readonly count: number;
  readonly selected: number;
  readonly loading: boolean;
  readonly failure: string | null;
  readonly empty: boolean;
}

// WHY: what is listed is the commits until one is opened, and its entries, or the log's, otherwise.
const shownList = (sheet: BookLogSheet): ShownList => {
  const { commits, opened } = sheet;

  if (commits !== null && opened === null) {
    return {
      commits: true,
      count: commits.commits.length,
      selected: commits.selected,
      loading: commits.loading,
      failure: commits.failure,
      empty: commits.empty,
    };
  }

  return {
    commits: false,
    count: sheet.entries.length,
    selected: sheet.selected,
    loading: sheet.loading,
    failure: sheet.failure,
    empty: sheet.empty,
  };
};

export default shownList;
