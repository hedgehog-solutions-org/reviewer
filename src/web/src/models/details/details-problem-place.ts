import type { DetailsProblem, Where } from '@typings/details-types';
import { ARCHIVE, DetailsField, TOP } from './details-types';

const LINE_KEYS: Readonly<Record<string, DetailsField>> = {
  title: DetailsField.Title,
  place: DetailsField.Place,
  description: DetailsField.Description,
  archive: DetailsField.ArchiveName,
  yearFrom: DetailsField.YearFrom,
  yearTo: DetailsField.YearTo,
  language: DetailsField.Language,
  authors: DetailsField.Authors,
  license: DetailsField.License,
  licenseUrl: DetailsField.LicenseUrl,
  scanSource: DetailsField.ScanSource,
};

// WHY: these patterns and the validator's words mirror the Python validator (tools/validate.py).
const PART_LINE = /^part '([^']*)'(, record \d+)?: (.*)$/;
const AUTHOR_LINE = /^author (\d+):/;
const ARCHIVE_LINE = /^archive: (\w+) /;
const NEEDS_LICENSE_URL = /^license .* needs licenseUrl$/;

const place = (line: string, hasPart: (id: string) => boolean): Partial<Where> => {
  const part = PART_LINE.exec(line);

  if (part) {
    const [, id = '', record, rest = ''] = part;

    if (!hasPart(id)) {
      return {};
    }

    if (!record) {
      return { part: id };
    }

    if (rest.endsWith('outside the book\'s years')) {
      return { field: DetailsField.YearFrom };
    }

    if (rest.endsWith('outside the part\'s years')) {
      return { part: id };
    }

    return {};
  }

  const author = AUTHOR_LINE.exec(line);

  if (author) {
    return { field: DetailsField.Authors, author: Number(author[1]) - 1 };
  }

  const archive = ARCHIVE_LINE.exec(line);

  if (archive) {
    const named = ARCHIVE.find(([, key]) => key === archive[1]);

    return { field: named ? named[0] : DetailsField.ArchiveName };
  }

  if (NEEDS_LICENSE_URL.test(line)) {
    return { field: DetailsField.LicenseUrl };
  }

  const [first = ''] = line.split(/[\s:]/, 1);
  const field = LINE_KEYS[first];

  return field ? { field } : {};
};

const placeProblems = (
  lines: readonly string[],
  hasPart: (id: string) => boolean,
): DetailsProblem[] => lines.map((line) => ({
  ...TOP, ...place(line, hasPart), check: null, text: line,
}));

export default placeProblems;
