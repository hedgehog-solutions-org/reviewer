import Enums from '@domain/enums';
import {
  AuthorKey, DetailsCheck, DetailsField, PartDetail, ScanSourceKey,
} from '@models/details/details-types';
import type { DetailsNote, DetailsProblem } from '@typings/details-types';

export const AUTHORS_SLOT = 'section:authors';
export const SCAN_SOURCE_SLOT = 'section:scanSource';
export const TOP_WHERE = 'top';

export const fieldSlot = (field: DetailsField): string => `field:${field}`;

export const scanSlot = (key: ScanSourceKey): string => `field:${DetailsField.ScanSource}.${key}`;

export const authorSlot = (index: number, key?: AuthorKey): string => (
  key === undefined ? `author:${index}` : `author:${index}:${key}`
);

export const partSlot = (id: string, key?: PartDetail): string => (
  key === undefined ? `part:${id}` : `part:${id}:${key}`
);

export const isScanSourceSlot = (slot: string): boolean => (
  slot === SCAN_SOURCE_SLOT || slot.startsWith(`field:${DetailsField.ScanSource}.`)
);

export const whereOf = (problem: DetailsProblem): string => {
  if (problem.part !== null) {
    return partSlot(problem.part);
  }

  if (problem.author !== null) {
    return authorSlot(problem.author);
  }

  return problem.field === null ? TOP_WHERE : fieldSlot(problem.field);
};

// WHY: the validator names an author's value in its own words ("author 2: url must be …").
const authorKeyOf = (problem: DetailsProblem): AuthorKey | undefined => {
  if (problem.check === DetailsCheck.AuthorName) {
    return AuthorKey.Name;
  }

  if (problem.check === DetailsCheck.AuthorEmail) {
    return AuthorKey.Email;
  }

  return Enums.parse(AuthorKey, /^author \d+: (\w+) /.exec(problem.text)?.[1]);
};

export const problemSlot = (
  problem: DetailsProblem,
  hasPart: (id: string) => boolean,
  authors: number,
): string | null => {
  if (problem.part !== null) {
    return hasPart(problem.part) ? partSlot(problem.part) : null;
  }

  if (problem.field === DetailsField.Authors) {
    const { author } = problem;

    if (author === null || author < 0 || author >= authors) {
      return AUTHORS_SLOT;
    }

    return authorSlot(author, authorKeyOf(problem));
  }

  if (problem.field === DetailsField.ScanSource) {
    return SCAN_SOURCE_SLOT;
  }

  return problem.field === null ? null : fieldSlot(problem.field);
};

export const noteSlot = (note: DetailsNote): string | null => {
  if (note.part !== null) {
    const key = Enums.parse(PartDetail, note.key);

    return key ? partSlot(note.part, key) : null;
  }

  if (note.author !== null) {
    const key = Enums.parse(AuthorKey, note.key);

    return key ? authorSlot(note.author, key) : null;
  }

  if (note.field === DetailsField.ScanSource) {
    const key = Enums.parse(ScanSourceKey, note.key);

    return key ? scanSlot(key) : null;
  }

  return note.field === null ? null : fieldSlot(note.field);
};
