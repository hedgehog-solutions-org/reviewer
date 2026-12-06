import { describe, expect, it } from 'vitest';

import type { BookDetails } from '@typings/details';
import DetailsModel, {
  AuthorKey, DetailsField, PartDetail, ScanSourceKey,
} from '@models/details/details-model';
import { details, onDisk } from '../../support/book-details';

describe('the file changed on disk: the edits again on what it has now', () => {
  it('takes the disk\'s values where nothing was typed, and keeps what was typed', () => {
    const model = new DetailsModel(details());
    model.set(DetailsField.File, '165');
    const { model: rebased, notes } = model.rebase(onDisk({ title: 'Назва з диска' }));
    expect(rebased.value(DetailsField.Title)).toBe('Назва з диска');
    expect(rebased.value(DetailsField.File)).toBe('165');
    expect(notes).toEqual([]);
    expect(rebased.changed).toBe(true);
    expect(rebased.change('v2').header.title).toBe('Назва з диска');
  });

  it('keeps the typed text of a field the disk changed too, with a note of the disk\'s', () => {
    const model = new DetailsModel(details());
    model.set(DetailsField.Title, 'Моя назва');
    model.setScanSource(ScanSourceKey.Name, 'Моє джерело');

    const { model: rebased, notes } = model.rebase(onDisk({
      title: 'Назва з диска', scanSource: { name: 'Джерело з диска' },
    }));

    expect(rebased.value(DetailsField.Title)).toBe('Моя назва');
    expect(rebased.scanSourceValue(ScanSourceKey.Name)).toBe('Моє джерело');

    expect(notes.map((note) => [note.field, note.key, note.disk])).toEqual([
      [DetailsField.Title, null, 'Назва з диска'],
      [DetailsField.ScanSource, ScanSourceKey.Name, 'Джерело з диска'],
    ]);
  });

  it('makes no note for a field typed to what the disk now has', () => {
    const model = new DetailsModel(details());
    model.set(DetailsField.Title, 'Та сама');
    expect(model.rebase(onDisk({ title: 'Та сама' })).notes).toEqual([]);
  });

  it('merges an author\'s value at the same author when the disk has the same people', () => {
    const model = new DetailsModel(details());
    model.setAuthor(1, AuthorKey.Url, 'https://bohdan.example.org');

    const { model: rebased, notes, authorsKept } = model.rebase(onDisk({
      authors: [
        { name: 'Olena Example', email: 'olena@example.org', role: 'transcriber' },
        {
          name: 'Bohdan', email: 'bohdan@example.org', url: 'https://example.org/b', role: 'reviewer',
        },
      ],
    }, { credited: [1] }));

    expect(authorsKept).toBe(false);
    expect(notes).toEqual([]);
    expect(rebased.authors[0]?.role).toBe('transcriber');
    expect(rebased.authors[1]?.url).toBe('https://bohdan.example.org');
    expect(rebased.authors[1]?.role).toBe('reviewer');
  });

  it('follows the disk\'s credited authors while the rows stand where they stood', () => {
    const model = new DetailsModel(details());
    model.setAuthor(1, AuthorKey.Url, 'https://bohdan.example.org');
    const { model: rebased } = model.rebase(onDisk({}, { credited: [1] }));
    expect(rebased.isCredited(1)).toBe(true);
  });

  it('keeps the typed text of an author value the disk changed too, with a note', () => {
    const model = new DetailsModel(details());
    model.setAuthor(1, AuthorKey.Role, 'reviewer');

    const { model: rebased, notes } = model.rebase(onDisk({
      authors: [{ name: 'Olena Example', email: 'olena@example.org' }, {
        name: 'Bohdan', email: 'bohdan@example.org', url: 'https://example.org/b', role: 'transcriber',
      }],
    }));

    expect(rebased.authors[1]?.role).toBe('reviewer');

    expect(notes.map((note) => [note.field, note.author, note.key, note.disk])).toEqual([
      [DetailsField.Authors, 1, AuthorKey.Role, 'transcriber'],
    ]);
  });

  it('keeps the typed rows, and says so, when the disk\'s authors no longer match by position', () => {
    const model = new DetailsModel(details());
    model.setAuthor(0, AuthorKey.Name, 'Olena E.');

    const result = model.rebase(onDisk({
      authors: [{ name: 'Iryna', email: 'iryna@example.org' },
        { name: 'Olena Example', email: 'olena@example.org' },
        { name: 'Bohdan', email: 'bohdan@example.org' }],
    }));

    expect(result.authorsKept).toBe(true);
    expect(result.model.authors.map((author) => author.name)).toEqual(['Olena E.', 'Bohdan']);
  });

  it('keeps the typed rows, and says so, when authors were removed here and changed on disk', () => {
    const model = new DetailsModel(details());
    model.removeAuthor(0);

    const result = model.rebase(onDisk({
      authors: [{ name: 'Olena Example', email: 'olena@example.org', url: 'https://o.example.org' },
        { name: 'Bohdan', email: 'bohdan@example.org' }],
    }));

    expect(result.authorsKept).toBe(true);
    expect(result.model.authors.map((author) => author.name)).toEqual(['Bohdan']);
  });

  it('keeps the typed rows without saying so when authors were removed here and not changed on disk', () => {
    const model = new DetailsModel(details());
    model.removeAuthor(0);
    const result = model.rebase(onDisk({}));
    expect(result.authorsKept).toBe(false);
    expect(result.model.authors.map((author) => author.name)).toEqual(['Bohdan']);
  });

  it('keeps the typed order of authors moved here', () => {
    const model = new DetailsModel(details());
    model.moveAuthorUp(1);
    const result = model.rebase(onDisk({ title: 'Назва з диска' }));
    expect(result.model.authors.map((author) => author.name)).toEqual(['Bohdan', 'Olena Example']);
    expect(result.authorsKept).toBe(false);
  });

  it('keeps the typed text of a part value the disk changed too, with a note of the part and key', () => {
    const model = new DetailsModel(details());
    model.setPart('deaths', PartDetail.Place, 'Моє місце');
    const base = details();

    const { model: rebased, notes } = model.rebase({
      ...base,
      version: 'v2',
      parts: [base.parts[0] as BookDetails['parts'][number],
        { ...base.parts[1], place: 'Місце з диска' } as BookDetails['parts'][number]],
    });

    expect(rebased.partValue('deaths', PartDetail.Place)).toBe('Моє місце');

    expect(notes.map((note) => [note.part, note.key, note.disk])).toEqual([
      ['deaths', PartDetail.Place, 'Місце з диска'],
    ]);
  });

  it('takes the disk\'s authors, whatever changed there, when none was typed into', () => {
    const model = new DetailsModel(details());
    model.set(DetailsField.Title, 'Моя назва');

    const { model: rebased, authorsKept } = model.rebase(onDisk({
      authors: [{ name: 'Iryna', email: 'iryna@example.org' }],
    }));

    expect(authorsKept).toBe(false);
    expect(rebased.authors.map((author) => author.name)).toEqual(['Iryna']);
  });

  it('merges parts by their id', () => {
    const model = new DetailsModel(details());
    model.setPart('births', PartDetail.Place, 'Вербки');
    const base = details();

    const { model: rebased } = model.rebase({
      ...base,
      version: 'v2',
      parts: [
        { id: 'marriages', title: 'Шлюби', fields: [] },
        { ...base.parts[0], title: 'Народжені' } as BookDetails['parts'][number],
      ],
    });

    expect(rebased.partValue('births', PartDetail.Title)).toBe('Народжені');
    expect(rebased.partValue('births', PartDetail.Place)).toBe('Вербки');
    expect(rebased.partValue('marriages', PartDetail.Title)).toBe('Шлюби');
    expect(Object.keys(rebased.change('v2').parts)).toEqual(['marriages', 'births']);
  });

  it('says a part typed into that the disk no longer has', () => {
    const model = new DetailsModel(details());
    model.setPart('deaths', PartDetail.Title, 'Померлі');
    const base = details();
    const { lostParts } = model.rebase({ ...base, version: 'v2', parts: [] });
    expect(lostParts).toEqual(['deaths']);
  });

  it('does not say a part that was not typed into and is gone from the disk', () => {
    const base = details();
    const { lostParts } = new DetailsModel(base).rebase({ ...base, version: 'v2', parts: [] });
    expect(lostParts).toEqual([]);
  });

  it('changes neither model\'s details', () => {
    const given = details();
    const disk = onDisk({ title: 'Назва з диска' });
    const before = [JSON.stringify(given), JSON.stringify(disk)];
    const model = new DetailsModel(given);
    model.set(DetailsField.Title, 'Моя');
    model.rebase(disk).model.set(DetailsField.Place, 'x');
    expect([JSON.stringify(given), JSON.stringify(disk)]).toEqual(before);
  });
});
