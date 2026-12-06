import { describe, expect, it } from 'vitest';

import DetailsModel, { DetailsField } from '@models/details/details-model';
import type { DetailsProblem } from '@typings/details-types';
import { details, only } from '../../support/book-details';

const placed = (line: string): DetailsProblem => (
  only(new DetailsModel(details()).placeProblems([line])));

describe('where the validator\'s lines belong', () => {
  it('puts a line naming a book key at its field', () => {
    const cases: readonly [string, DetailsField][] = [
      ['title must be non-empty text', DetailsField.Title],
      ['place must be non-empty text', DetailsField.Place],
      ['description must be non-empty text', DetailsField.Description],
      ['yearFrom and yearTo must be integers', DetailsField.YearFrom],
      ['yearFrom is after yearTo', DetailsField.YearFrom],
      ['language must be a list of distinct language tags, e.g. ["uk"]', DetailsField.Language],
      ['license must be an SPDX identifier or LicenseRef-<name>', DetailsField.License],
      ['licenseUrl must be an http(s) address', DetailsField.LicenseUrl],
      ['scanSource: urlTemplate must be an http(s) address with {id} in it', DetailsField.ScanSource],
      ['authors must be a list with at least one author', DetailsField.Authors],
    ];

    cases.forEach(([line, field]) => {
      const problem = placed(line);
      expect(problem.field, line).toBe(field);
      expect(problem.part).toBe(null);
      expect(problem.check).toBe(null);
      expect(problem.text).toBe(line);
    });
  });

  it('puts a line about the archive at the archive key it names', () => {
    expect(placed('archive: name must be non-empty text').field).toBe(DetailsField.ArchiveName);

    expect(placed('archive: fonds must be non-empty text; leave it out when there is none').field)
      .toBe(DetailsField.Fonds);

    expect(placed('archive: file must be non-empty text; leave it out when there is none').field)
      .toBe(DetailsField.File);
  });

  it('puts a line about the archive as a whole at the archive\'s name', () => {
    const line = 'archive must be an object with the archive\'s name; leave it out when there is none';
    expect(placed(line).field).toBe(DetailsField.ArchiveName);
  });

  it('puts a line about a licence that needs its address at the address', () => {
    expect(placed('license \'LicenseRef-x\' needs licenseUrl').field).toBe(DetailsField.LicenseUrl);
  });

  it('puts a line about an author at that author, counted from one', () => {
    const problem = placed('author 2: url must be an http(s) address');
    expect(problem.field).toBe(DetailsField.Authors);
    expect(problem.author).toBe(1);
  });

  it('puts a line naming a part at that part', () => {
    const problem = placed('part \'deaths\': years 1940–1946 are outside the book\'s years');
    expect(problem.part).toBe('deaths');
    expect(problem.field).toBe(null);
  });

  it('puts a record\'s year outside the book\'s years at the book\'s years', () => {
    const problem = placed('part \'births\', record 1: year 1946 is outside the book\'s years');
    expect(problem.field).toBe(DetailsField.YearFrom);
    expect(problem.part).toBe(null);
  });

  it('puts a record\'s year outside its part\'s years at that part', () => {
    const problem = placed('part \'deaths\', record 3: year 1947 is outside the part\'s years');
    expect(problem.part).toBe('deaths');
  });

  it('puts the other lines at the top of the form', () => {
    ['missing keys: license', 'part \'births\', record 2: field \'name\' is empty; leave it out',
      'part \'nope\': title must be non-empty text', 'createdAt is after updatedAt'].forEach((line) => {
      const problem = placed(line);
      expect(problem.field, line).toBe(null);
      expect(problem.part, line).toBe(null);
      expect(problem.author, line).toBe(null);
      expect(problem.text).toBe(line);
    });
  });
});
