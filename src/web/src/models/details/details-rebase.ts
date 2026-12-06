import type { AuthorRow, DetailsNote, DetailsState } from '@typings/details-types';
import {
  ARCHIVE, AUTHOR_KEYS, BOOK_TEXT, DetailsField, PART_KEYS, SCAN_SOURCE_KEYS,
} from './details-types';

export interface RebaseResult {
  readonly notes: readonly DetailsNote[];
  readonly authorsKept: boolean;
  readonly lostParts: readonly string[];
}

type At = (where: Partial<DetailsNote>) => Omit<DetailsNote, 'disk'>;

const merge = (
  typed: string,
  was: string,
  disk: string,
  where: Omit<DetailsNote, 'disk'>,
  notes: DetailsNote[],
): boolean => {
  if (typed === was) {
    return false;
  }

  if (disk !== was && disk !== typed) {
    notes.push({ ...where, disk });
  }

  return true;
};

const rebaseAuthors = (
  mine: DetailsState,
  model: DetailsState,
  notes: DetailsNote[],
  at: At,
): boolean => {
  const was = mine.start.rows;
  const typed = mine.rows;
  const disk = model.rows;

  const same = (row: Readonly<AuthorRow>, other: Readonly<AuthorRow> | undefined): boolean => (
    other !== undefined && AUTHOR_KEYS.every((key) => row[key] === other[key]));

  const differ = (rows: readonly Readonly<AuthorRow>[]): boolean => (
    rows.length !== was.length || rows.some((row, index) => !same(row, was[index])));

  if (!mine.reshaped && !differ(typed)) {
    return false;
  }

  const aligned = !mine.reshaped && disk.length === was.length && disk.every((row, index) => (
    row.email === was[index]?.email || row.name === was[index]?.name));

  if (!aligned || !differ(disk)) {
    const kept = typed.map((row, index) => ({
      ...row, credited: aligned ? (disk[index]?.credited ?? row.credited) : row.credited,
    }));

    disk.splice(0, disk.length, ...kept);
    model.reshape(mine.reshaped || !aligned);

    return !aligned && differ(model.start.rows);
  }

  typed.forEach((row, index) => {
    const before = was[index];
    const now = disk[index];

    if (!before || !now) {
      return;
    }

    AUTHOR_KEYS.forEach((key) => {
      const where = at({ field: DetailsField.Authors, author: index, key });

      if (merge(row[key], before[key], now[key], where, notes)) {
        now[key] = row[key];
      }
    });
  });

  return false;
};

export const rebaseState = (mine: DetailsState, model: DetailsState): RebaseResult => {
  const notes: DetailsNote[] = [];
  const { start } = mine;

  const at: At = (where) => ({
    field: null, part: null, author: null, key: null, ...where,
  });

  const fields = [...BOOK_TEXT, DetailsField.Language, ...ARCHIVE.map(([field]) => field)];

  fields.forEach((field) => {
    const typed = mine.text.get(field) ?? '';

    if (merge(typed, start.text.get(field) ?? '', model.text.get(field) ?? '', at({ field }), notes)) {
      model.text.set(field, typed);
    }
  });

  const { source } = model;

  SCAN_SOURCE_KEYS.forEach((key) => {
    const where = at({ field: DetailsField.ScanSource, key });

    if (merge(mine.source[key], start.source[key], source[key], where, notes)) {
      source[key] = mine.source[key];
    }
  });

  const authorsKept = rebaseAuthors(mine, model, notes, at);
  const lostParts: string[] = [];

  mine.partRows.forEach((row, id) => {
    const was = start.parts.get(id);
    const disk = model.partRows.get(id);

    if (!was) {
      return;
    }

    if (!disk) {
      if (PART_KEYS.some((key) => row[key] !== was[key])) {
        lostParts.push(id);
      }

      return;
    }

    PART_KEYS.forEach((key) => {
      if (merge(row[key], was[key], disk[key], at({ part: id, key }), notes)) {
        disk[key] = row[key];
      }
    });
  });

  return { notes, authorsKept, lostParts };
};
