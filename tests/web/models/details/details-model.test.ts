import { describe, expect, it } from 'vitest';

import DetailsModel, {
  AuthorKey, DetailsCheck, DetailsField, LONG_TEXT_MAX, PartDetail, ScanSourceKey, TEXT_MAX,
} from '@models/details/details-model';
import type { DetailsProblem } from '@typings/details-types';
import { details, only } from '../../support/book-details';

const problemOf = (change: (model: DetailsModel) => void, base = details()): DetailsProblem => {
  const model = new DetailsModel(base);
  change(model);

  return only(model.problems());
};

const ARCHIVE_FIELDS = [
  DetailsField.ArchiveName, DetailsField.Fonds, DetailsField.Inventory, DetailsField.File,
];

describe('DetailsModel', () => {
  describe('what the form shows', () => {
    it('shows the book\'s texts as typed text', () => {
      const model = new DetailsModel(details());
      expect(model.value(DetailsField.Title)).toBe('Тестова книга');
      expect(model.value(DetailsField.Fonds)).toBe('Р-6508');
    });

    it('shows a year as its digits', () => {
      expect(new DetailsModel(details()).value(DetailsField.YearFrom)).toBe('1946');
    });

    it('shows the languages in one line, separated by commas', () => {
      expect(new DetailsModel(details()).value(DetailsField.Language)).toBe('uk, ru');
    });

    it('shows a value the book does not have as empty text', () => {
      const model = new DetailsModel(details());
      expect(model.value(DetailsField.LicenseUrl)).toBe('');
      expect(model.partValue('births', PartDetail.YearFrom)).toBe('');
      expect(model.scanSourceValue(ScanSourceKey.Name)).toBe('');
    });

    it('shows a part\'s values as text', () => {
      expect(new DetailsModel(details()).partValue('deaths', PartDetail.Place)).toBe('Шульгівка');
    });

    it('shows an unknown part as empty text', () => {
      expect(new DetailsModel(details()).partValue('nope', PartDetail.Title)).toBe('');
    });

    it('shows each author with the values the book has', () => {
      const model = new DetailsModel(details());
      expect(model.authors[1]?.role).toBe('editor');
      expect(model.authors[0]?.url).toBe('');
    });

    it('shows the scan source the book has', () => {
      const model = new DetailsModel(details({
        header: { ...details().header, scanSource: { name: 'FS', idPattern: '^\\d+$' } },
      }));

      expect(model.scanSourceValue(ScanSourceKey.Name)).toBe('FS');
      expect(model.scanSourceValue(ScanSourceKey.IdPattern)).toBe('^\\d+$');
      expect(model.scanSourceValue(ScanSourceKey.Url)).toBe('');
    });

    it('shows the book\'s parts as the book has them, not edited', () => {
      const given = details();
      expect(new DetailsModel(given).parts).toEqual(given.parts);
    });

    it('shows the keys that are never written, as the book has them', () => {
      const given = details();
      expect(new DetailsModel(given).readOnly).toEqual(given.readOnly);
    });
  });

  describe('whether the form holds anything the book does not have', () => {
    it('holds nothing new until a value is changed, and nothing again once it is put back', () => {
      const model = new DetailsModel(details());
      expect(model.changed).toBe(false);
      model.set(DetailsField.File, '165');
      expect(model.changed).toBe(true);
      model.set(DetailsField.File, '164');
      expect(model.changed).toBe(false);
    });

    it('counts an edited part value as a change', () => {
      const model = new DetailsModel(details());
      model.setPart('births', PartDetail.Place, 'Вербки');
      expect(model.changed).toBe(true);
    });

    it('counts an edited scan source as a change', () => {
      const model = new DetailsModel(details());
      model.setScanSource(ScanSourceKey.Name, 'FS');
      expect(model.changed).toBe(true);
    });

    it('counts an added author as a change', () => {
      const model = new DetailsModel(details());
      model.addAuthor();
      expect(model.changed).toBe(true);
    });

    it('counts a reordered author list as a change', () => {
      const model = new DetailsModel(details());
      model.moveAuthorUp(1);
      expect(model.changed).toBe(true);
    });
  });

  describe('what is typed into the form', () => {
    it('does not take a text typed for the authors or the scan source as a whole', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.Authors, 'x');
      model.set(DetailsField.ScanSource, 'x');
      expect(model.value(DetailsField.Authors)).toBe('');
      expect(model.changed).toBe(false);
    });

    it('ignores a value typed for a part the book does not have', () => {
      const model = new DetailsModel(details());
      model.setPart('nope', PartDetail.Title, 'x');
      expect(model.partValue('nope', PartDetail.Title)).toBe('');
      expect(model.changed).toBe(false);
    });

    it('ignores a value typed for an author the form does not have', () => {
      const model = new DetailsModel(details());
      model.setAuthor(5, AuthorKey.Name, 'x');
      expect(model.changed).toBe(false);
    });
  });

  describe('the checks made at once', () => {
    it('finds no problem in a valid book', () => {
      expect(new DetailsModel(details()).problems()).toEqual([]);
    });

    it('needs a title, a place and a description', () => {
      [DetailsField.Title, DetailsField.Place, DetailsField.Description].forEach((field) => {
        const problem = problemOf((model) => model.set(field, '   '));
        expect(problem.field).toBe(field);
        expect(problem.check).toBe(DetailsCheck.Required);
      });
    });

    it('needs the name of an archive named by any other key', () => {
      const problem = problemOf((model) => model.set(DetailsField.ArchiveName, ' '));
      expect(problem.field).toBe(DetailsField.ArchiveName);
      expect(problem.check).toBe(DetailsCheck.ArchiveName);
    });

    it('accepts an archive with no keys at all', () => {
      const model = new DetailsModel(details());
      ARCHIVE_FIELDS.forEach((field) => model.set(field, ''));
      expect(model.problems()).toEqual([]);
    });

    it('needs a year to be a whole number', () => {
      const problem = problemOf((model) => model.set(DetailsField.YearTo, '1947а'));
      expect(problem.field).toBe(DetailsField.YearTo);
      expect(problem.check).toBe(DetailsCheck.WholeYear);
    });

    it('needs the book to have its years', () => {
      const problem = problemOf((model) => model.set(DetailsField.YearFrom, ''));
      expect(problem.field).toBe(DetailsField.YearFrom);
      expect(problem.check).toBe(DetailsCheck.WholeYear);
    });

    it('finds a problem in a form with an invalid year, so a save never sends NaN', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.YearFrom, '19x6');
      model.set(DetailsField.YearTo, '-5');

      expect(model.problems().map((problem) => [problem.field, problem.check])).toEqual([
        [DetailsField.YearFrom, DetailsCheck.WholeYear],
        [DetailsField.YearTo, DetailsCheck.WholeYear],
      ]);
    });

    it('needs the first year not to be after the last', () => {
      const problem = problemOf((model) => model.set(DetailsField.YearFrom, '1948'));
      expect(problem.field).toBe(DetailsField.YearFrom);
      expect(problem.check).toBe(DetailsCheck.YearsOrder);
    });

    it('does not compare the years in order while one of them is not a whole number', () => {
      const problem = problemOf((model) => {
        model.set(DetailsField.YearFrom, '1948');
        model.set(DetailsField.YearTo, 'x');
      });

      expect(problem.check).toBe(DetailsCheck.WholeYear);
    });

    it('needs a part\'s years to be given together', () => {
      const problem = problemOf((model) => model.setPart('births', PartDetail.YearFrom, '1946'));
      expect(problem.part).toBe('births');
      expect(problem.field).toBe(null);
      expect(problem.check).toBe(DetailsCheck.PartYearsTogether);
    });

    it('needs a part\'s years to be within the book\'s', () => {
      const problem = problemOf((model) => model.setPart('deaths', PartDetail.YearTo, '1950'));
      expect(problem.part).toBe('deaths');
      expect(problem.check).toBe(DetailsCheck.PartYearsOutside);
    });

    it('needs a part\'s years to be whole numbers', () => {
      const problem = problemOf((model) => model.setPart('deaths', PartDetail.YearTo, 'x'));
      expect(problem.check).toBe(DetailsCheck.WholeYear);
    });

    it('needs a part\'s first year not to be after its last', () => {
      const model = new DetailsModel(details());
      model.setPart('deaths', PartDetail.YearFrom, '1947');
      model.setPart('deaths', PartDetail.YearTo, '1946');
      expect(only(model.problems()).check).toBe(DetailsCheck.YearsOrder);
    });

    it('does not compare a part\'s years with the book\'s while the book\'s years are wrong', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.YearTo, 'x');
      model.setPart('deaths', PartDetail.YearTo, '1950');
      expect(model.problems().map((problem) => problem.check)).toEqual([DetailsCheck.WholeYear]);
    });

    it('accepts a part without years even when the book has years', () => {
      const model = new DetailsModel(details());
      model.setPart('deaths', PartDetail.YearFrom, '');
      model.setPart('deaths', PartDetail.YearTo, '');
      expect(model.problems()).toEqual([]);
    });

    it('needs a part\'s title', () => {
      const problem = problemOf((model) => model.setPart('births', PartDetail.Title, ''));
      expect(problem.part).toBe('births');
      expect(problem.check).toBe(DetailsCheck.Required);
    });

    it('needs every author to have a name', () => {
      const problem = problemOf((model) => model.setAuthor(1, AuthorKey.Name, ' '));
      expect(problem.field).toBe(DetailsField.Authors);
      expect(problem.author).toBe(1);
      expect(problem.check).toBe(DetailsCheck.AuthorName);
    });

    it('needs every author to have an e-mail address of the form name@domain.tld', () => {
      ['', 'olena', 'olena@example', 'ol ena@example.org'].forEach((email) => {
        const problem = problemOf((model) => model.setAuthor(0, AuthorKey.Email, email));
        expect(problem.author).toBe(0);
        expect(problem.check).toBe(DetailsCheck.AuthorEmail);
      });
    });

    it('needs the book to have an author', () => {
      const model = new DetailsModel(details());
      model.removeAuthor(1);
      model.removeAuthor(0);
      const problem = only(model.problems());
      expect(problem.field).toBe(DetailsField.Authors);
      expect(problem.author).toBe(null);
      expect(problem.check).toBe(DetailsCheck.NoAuthors);
    });

    it('needs a licence', () => {
      const problem = problemOf((model) => model.set(DetailsField.License, ''));
      expect(problem.field).toBe(DetailsField.License);
      expect(problem.check).toBe(DetailsCheck.Required);
    });

    it('needs a LicenseRef- licence to have its address', () => {
      const problem = problemOf((model) => model.set(DetailsField.License, 'LicenseRef-archive'));
      expect(problem.field).toBe(DetailsField.LicenseUrl);
      expect(problem.check).toBe(DetailsCheck.LicenseUrl);
    });

    it('accepts a LicenseRef- licence with its address', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.License, 'LicenseRef-archive');
      model.set(DetailsField.LicenseUrl, 'https://archive.example.org/terms');
      expect(model.problems()).toEqual([]);
    });

    it('needs the languages to be distinct language tags', () => {
      ['uk, uk', 'Ukrainian', 'uk; ru'].forEach((language) => {
        const problem = problemOf((model) => model.set(DetailsField.Language, language));
        expect(problem.field).toBe(DetailsField.Language);
        expect(problem.check).toBe(DetailsCheck.Language);
      });
    });

    it('accepts a language tag with a region, separated by spaces or commas', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.Language, 'uk-UA  ru,en');
      expect(model.problems()).toEqual([]);
    });

    it('accepts a book without languages', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.Language, '');
      expect(model.problems()).toEqual([]);
    });

    it('needs the name of a scan source named by any other key', () => {
      const problem = problemOf((model) => (
        model.setScanSource(ScanSourceKey.Url, 'https://scans.example.org')));

      expect(problem.field).toBe(DetailsField.ScanSource);
      expect(problem.check).toBe(DetailsCheck.ScanSourceName);
    });

    it('reports the problems in the form\'s order', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.License, '');
      model.set(DetailsField.Title, '');

      expect(model.problems().map((problem) => problem.field)).toEqual([
        DetailsField.Title, DetailsField.License,
      ]);
    });
  });

  describe('the change that is written', () => {
    it('has the version, the whole header and every part\'s keys', () => {
      const change = new DetailsModel(details()).change('v1');
      expect(change.version).toBe('v1');
      expect(change.header).toEqual(details().header);

      expect(change.parts).toEqual({
        births: { title: 'Народження' },
        deaths: {
          title: 'Смерті', place: 'Шульгівка', yearFrom: 1946, yearTo: 1946,
        },
      });
    });

    it('carries an edited archive key', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.File, '165');
      expect(model.change('v1').header.archive?.file).toBe('165');
    });

    it('carries a year as a number', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.YearTo, '1950');
      expect(model.change('v1').header.yearTo).toBe(1950);
    });

    it('carries the languages typed, the main one first', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.Language, 'ru  uk,en');
      expect(model.change('v1').header.language).toEqual(['ru', 'uk', 'en']);
    });

    it('carries an edited part with its years as numbers', () => {
      const model = new DetailsModel(details());
      model.setPart('births', PartDetail.YearFrom, '1947');
      model.setPart('births', PartDetail.YearTo, '1948');
      model.setPart('births', PartDetail.Place, 'Вербки');

      expect(model.change('v1').parts.births).toEqual({
        title: 'Народження', place: 'Вербки', yearFrom: 1947, yearTo: 1948,
      });
    });

    it('carries no archive when only its name is empty, and says the name is needed', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.ArchiveName, '');
      expect('archive' in model.change('v1').header).toBe(false);

      expect(model.problems().map((problem) => [problem.field, problem.check])).toEqual([
        [DetailsField.ArchiveName, DetailsCheck.ArchiveName],
      ]);
    });

    it('carries the scan source with its empty name when another key is filled, and says the name is needed', () => {
      const model = new DetailsModel(details());
      model.setScanSource(ScanSourceKey.Url, 'https://scans.example.org');

      expect(model.change('v1').header.scanSource).toEqual({
        name: '', url: 'https://scans.example.org',
      });

      expect(only(model.problems()).check).toBe(DetailsCheck.ScanSourceName);
    });

    it('leaves out the archive when its name is empty', () => {
      const model = new DetailsModel(details());
      ARCHIVE_FIELDS.forEach((field) => model.set(field, ''));
      expect('archive' in model.change('v1').header).toBe(false);
    });

    it('leaves out an empty optional archive key', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.Fonds, ' ');
      expect(model.change('v1').header.archive).toEqual({ name: 'ДАДнО', inventory: '14', file: '164' });
    });

    it('leaves out the languages when there are none', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.Language, '');
      expect('language' in model.change('v1').header).toBe(false);
    });

    it('leaves out an author\'s empty url and role', () => {
      const model = new DetailsModel(details());
      model.setAuthor(1, AuthorKey.Url, '');
      model.setAuthor(1, AuthorKey.Role, '');
      expect(model.change('v1').header.authors?.[1]).toEqual({ name: 'Bohdan', email: 'bohdan@example.org' });
    });

    it('leaves out a part\'s empty place and years', () => {
      const model = new DetailsModel(details());
      model.setPart('deaths', PartDetail.Place, '');
      model.setPart('deaths', PartDetail.YearFrom, '');
      model.setPart('deaths', PartDetail.YearTo, '');
      expect(model.change('v1').parts.deaths).toEqual({ title: 'Смерті' });
    });

    it('leaves out an empty licence address', () => {
      expect('licenseUrl' in new DetailsModel(details()).change('v1').header).toBe(false);
    });

    it('carries the licence address when given', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.License, 'LicenseRef-archive');
      model.set(DetailsField.LicenseUrl, 'https://archive.example.org/terms');
      expect(model.change('v1').header.licenseUrl).toBe('https://archive.example.org/terms');
    });

    it('carries the licence without the spaces around it', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.License, '  MIT ');
      expect(model.change('v1').header.license).toBe('MIT');
    });

    it('carries the scan source when given, with only the keys filled', () => {
      const model = new DetailsModel(details());
      model.setScanSource(ScanSourceKey.Name, 'FamilySearch');
      model.setScanSource(ScanSourceKey.UrlTemplate, 'https://fs.example.org/{id}');

      expect(model.change('v1').header.scanSource).toEqual({
        name: 'FamilySearch', urlTemplate: 'https://fs.example.org/{id}',
      });
    });

    it('leaves out the scan source when none of its keys is filled', () => {
      expect('scanSource' in new DetailsModel(details()).change('v1').header).toBe(false);
    });

    it('leaves out a removed author and carries an added one', () => {
      const model = new DetailsModel(details());
      model.removeAuthor(0);
      model.addAuthor();
      model.setAuthor(1, AuthorKey.Name, 'Iryna');
      model.setAuthor(1, AuthorKey.Email, 'iryna@example.org');

      expect(model.change('v1').header.authors).toEqual([
        {
          name: 'Bohdan', email: 'bohdan@example.org', url: 'https://example.org/b', role: 'editor',
        },
        { name: 'Iryna', email: 'iryna@example.org' },
      ]);
    });

    it('puts an author moved up before the one above', () => {
      const model = new DetailsModel(details());
      model.moveAuthorUp(1);

      expect(model.change('v1').header.authors?.map((author) => author.name))
        .toEqual(['Bohdan', 'Olena Example']);
    });

    it('keeps the first author first when moved up', () => {
      const model = new DetailsModel(details());
      model.moveAuthorUp(0);

      expect(model.change('v1').header.authors?.map((author) => author.name))
        .toEqual(['Olena Example', 'Bohdan']);
    });

    it('carries a full header back unchanged', () => {
      const full = details({
        header: {
          ...details().header,
          license: 'LicenseRef-archive',
          licenseUrl: 'https://archive.example.org/terms',
          scanSource: {
            name: 'FamilySearch', url: 'https://fs.example.org', idPattern: '^\\d+$', urlTemplate: 'https://fs.example.org/{id}',
          },
          authors: [{ name: 'Olena', email: 'olena@example.org', role: 'transcriber' }],
        },
      });

      const model = new DetailsModel(full);
      expect(model.change('v1').header).toEqual(full.header);
      expect(model.changed).toBe(false);
    });

    it('carries text with newlines through unchanged', () => {
      const description = 'Рядок один.\nРядок два.\r\nТри.';
      const given = details({ header: { ...details().header, description } });
      expect(new DetailsModel(given).change('v1').header.description).toBe(description);
    });

    it('a year that is not a whole number is no number in the change, and the form has a problem', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.YearFrom, '19x6');
      model.set(DetailsField.YearTo, '');
      const { header } = model.change('v1');
      expect(header.yearFrom).toBeNaN();
      expect(header.yearTo).toBeNaN();
      expect(model.problems().length).toBeGreaterThan(0);
    });

    it('a part year that is not a whole number is no number in the change, and the form has a problem', () => {
      const model = new DetailsModel(details());
      model.setPart('deaths', PartDetail.YearTo, 'x');
      expect(model.change('v1').parts.deaths?.yearTo).toBeNaN();
      expect(model.problems().length).toBeGreaterThan(0);
    });
  });

  describe('the authors the repository credited', () => {
    it('keeps a credited author: not removed, the e-mail not changed, the rest editable', () => {
      const model = new DetailsModel(details({ credited: [1] }));
      expect(model.isCredited(0)).toBe(false);
      expect(model.isCredited(1)).toBe(true);
      model.removeAuthor(1);
      model.setAuthor(1, AuthorKey.Email, 'other@example.org');
      model.setAuthor(1, AuthorKey.Name, 'Bohdan K.');

      expect(model.change('v1').header.authors?.[1]).toEqual({
        name: 'Bohdan K.', email: 'bohdan@example.org', url: 'https://example.org/b', role: 'editor',
      });
    });

    it('keeps an author credited when moved', () => {
      const model = new DetailsModel(details({ credited: [1] }));
      model.moveAuthorUp(1);
      expect(model.isCredited(0)).toBe(true);
      expect(model.isCredited(1)).toBe(false);
    });

    it('still refuses to remove a credited author after moving them', () => {
      const model = new DetailsModel(details({ credited: [1] }));
      model.moveAuthorUp(1);
      model.removeAuthor(0);
      expect(model.authors.map((author) => author.name)).toEqual(['Bohdan', 'Olena Example']);
      expect(model.isCredited(0)).toBe(true);
    });

    it('keeps the credit with the person when the other author is removed', () => {
      const model = new DetailsModel(details({ credited: [1] }));
      model.moveAuthorUp(1);
      model.removeAuthor(1);
      expect(model.authors.length).toBe(1);
      expect(model.isCredited(0)).toBe(true);
    });

    it('does not credit an author added here', () => {
      const model = new DetailsModel(details());
      model.addAuthor();
      expect(model.isCredited(2)).toBe(false);
    });

    it('does not credit an author the form does not have', () => {
      expect(new DetailsModel(details()).isCredited(9)).toBe(false);
    });
  });

  describe('the details the model was given', () => {
    it('are never changed by the model', () => {
      const given = details({ credited: [1] });
      const before = JSON.stringify(given);
      const model = new DetailsModel(given);
      model.set(DetailsField.Title, 'Інша');
      model.set(DetailsField.Fonds, '');
      model.setPart('births', PartDetail.Title, 'Інші');
      model.setAuthor(0, AuthorKey.Name, 'Other');
      model.removeAuthor(0);
      model.addAuthor();
      model.moveAuthorUp(1);
      model.change('v1');
      expect(JSON.stringify(given)).toBe(before);
    });
  });

  describe('what the server refuses before the validator', () => {
    it('refuses a control character at the book field that has it', () => {
      const problem = problemOf((model) => model.set(DetailsField.Place, 'Домо\u0007ткань'));
      expect(problem.field).toBe(DetailsField.Place);
      expect(problem.check).toBe(DetailsCheck.ControlCharacter);
    });

    it('refuses a control character at the author that has it', () => {
      const problem = problemOf((model) => model.setAuthor(1, AuthorKey.Name, 'Bohdan\u001b'));
      expect(problem.author).toBe(1);
      expect(problem.check).toBe(DetailsCheck.ControlCharacter);
    });

    it('refuses a control character at the part that has it', () => {
      const problem = problemOf((model) => model.setPart('births', PartDetail.Place, 'a\u0000'));
      expect(problem.part).toBe('births');
      expect(problem.check).toBe(DetailsCheck.ControlCharacter);
    });

    it('refuses a control character at the scan source that has it', () => {
      const problem = problemOf((model) => {
        model.setScanSource(ScanSourceKey.Name, 'F\u0001S');
      });

      expect(problem.field).toBe(DetailsField.ScanSource);
      expect(problem.check).toBe(DetailsCheck.ControlCharacter);
    });

    it('accepts a tab, a newline and a carriage return', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.Description, 'один\tдва\r\nтри\rчотири\n');
      expect(model.problems()).toEqual([]);
    });

    it('says a problem once for a place however many of its values have it', () => {
      const model = new DetailsModel(details());
      model.setAuthor(0, AuthorKey.Role, 'a\u0001');
      model.setAuthor(0, AuthorKey.Url, 'b\u0001');
      expect(only(model.problems()).author).toBe(0);
    });

    it('accepts a text of the longest length: 2000 characters, the description 20000', () => {
      expect(TEXT_MAX).toBe(2000);
      expect(LONG_TEXT_MAX).toBe(20000);
      const model = new DetailsModel(details());
      model.set(DetailsField.Title, 'к'.repeat(TEXT_MAX));
      model.set(DetailsField.Description, 'к'.repeat(LONG_TEXT_MAX));
      expect(model.problems()).toEqual([]);
    });

    it('refuses a text longer than 2000 characters at its field', () => {
      const problem = problemOf((model) => model.set(DetailsField.Title, 'к'.repeat(TEXT_MAX + 1)));
      expect(problem.field).toBe(DetailsField.Title);
      expect(problem.check).toBe(DetailsCheck.TooLong);
    });

    it('refuses a description longer than 20000 characters', () => {
      const problem = problemOf((model) => (
        model.set(DetailsField.Description, 'к'.repeat(LONG_TEXT_MAX + 1))));

      expect(problem.check).toBe(DetailsCheck.TooLong);
    });

    it('refuses a scan source text longer than 2000 characters at the scan source', () => {
      const problem = problemOf((model) => {
        model.setScanSource(ScanSourceKey.Name, 'FS');
        model.setScanSource(ScanSourceKey.IdPattern, 'x'.repeat(TEXT_MAX + 1));
      });

      expect(problem.field).toBe(DetailsField.ScanSource);
      expect(problem.check).toBe(DetailsCheck.TooLong);
    });

    it('counts a CR LF as one character', () => {
      const model = new DetailsModel(details());
      model.set(DetailsField.Title, 'к\r\n'.repeat(1000));
      expect(model.problems()).toEqual([]);
    });
  });
});
