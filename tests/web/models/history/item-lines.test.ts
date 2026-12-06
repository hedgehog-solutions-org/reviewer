import { describe, expect, it } from 'vitest';

import { HistoryItem, type LastLine } from '@domain/history';
import {
  type Change, ChangeKind, ChangeState, HeldCode, Review, type SyncView,
} from '@domain/sync';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import ItemLines from '@models/history/item-lines';
import { LOCAL, linked } from '../../support/sync-views';

const en = new Translator();
const uk = new Translator(Language.Ukrainian);
const dates = (iso: string): string => `<${iso.slice(0, 10)}>`;

const line = (action: string, by = 'Іван П.', at = '2026-11-27T10:00:00.000Z'): LastLine => ({ at, by, action });

const lines = (more: Partial<SyncView>, i18n = en): ItemLines => (
  new ItemLines(linked(more), i18n, dates));

const ACTIONS: readonly [string, string, string][] = [
  ['created', '<2026-11-27> · created · Іван П.', '<2026-11-27> · створено · Іван П.'],
  ['changed', '<2026-11-27> · changed · Іван П.', '<2026-11-27> · змінено · Іван П.'],
  ['approved', '<2026-11-27> · approved · Іван П.', '<2026-11-27> · схвалено · Іван П.'],
  ['accepted', '<2026-11-27> · accepted · Іван П.', '<2026-11-27> · прийнято · Іван П.'],
  ['rejected', '<2026-11-27> · rejected · Іван П.', '<2026-11-27> · відхилено · Іван П.'],
  ['removed', '<2026-11-27> · removed · Іван П.', '<2026-11-27> · вилучено · Іван П.'],
  ['archived', '<2026-11-27> · archived · Іван П.', '<2026-11-27> · archived · Іван П.'],
];

describe('ItemLines', () => {
  it("a record's last line in each language, for each action (one not known, as it comes)", () => {
    ACTIONS.forEach(([action, english, ukrainian]) => {
      const view = { written: { records: { r1: line(action) }, parts: {}, description: null } };
      expect(lines(view).forRecord('r1')?.text).toBe(english);
      expect(lines(view, uk).forRecord('r1')?.text).toBe(ukrainian);
      expect(lines(view).forRecord('r1')?.opens).toEqual({ item: HistoryItem.Record, id: 'r1' });
    });
  });

  it('its title is the whole line, and says it opens the history', () => {
    const view = { written: { records: { r1: line('accepted', 'Олена Костянтинівна Кравчук-Шевченко') }, parts: {}, description: null } };

    expect(lines(view).forRecord('r1')?.title)
      .toBe('<2026-11-27> · accepted · Олена Костянтинівна Кравчук-Шевченко. Show its history');
  });

  it("a record changed here, or sent, keeps the repository's line; one added here has none", () => {
    const view = {
      written: { records: { r1: line('accepted'), s1: line('created') }, parts: {}, description: null },
      changedHere: { records: ['r1', 'n1'], parts: [], description: false },
      changes: [
        { kind: ChangeKind.Edit, record: 'r1', state: ChangeState.Local },
        { kind: ChangeKind.Add, record: 'n1', state: ChangeState.Local },
        {
          kind: ChangeKind.Edit, record: 's1', state: ChangeState.Local, heldCode: HeldCode.Awaiting,
        },
        {
          kind: ChangeKind.Add, record: 's2', state: ChangeState.Local, heldCode: HeldCode.Awaiting,
        },
      ] as Change[],
    };

    const edited = lines(view).forRecord('r1');
    expect(edited?.text).toBe('<2026-11-27> · accepted · Іван П.');
    expect(edited?.opens).toEqual({ item: HistoryItem.Record, id: 'r1' });
    expect(lines(view, uk).forRecord('r1')?.text).toBe('<2026-11-27> · прийнято · Іван П.');
    expect(lines(view).forRecord('n1')).toBeNull();
    expect(lines(view).forRecord('s1')?.text).toBe('<2026-11-27> · created · Іван П.');
    expect(lines(view).forRecord('s2')).toBeNull();
  });

  it('a waiting record is not reviewed, its title naming its author; an accepted one is reviewed', () => {
    const view = {
      written: { records: { r1: line('created'), r2: line('created'), r3: line('accepted') }, parts: {}, description: null },
      review: {
        records: {
          r1: { state: Review.Waiting, author: 'Olena', own: false },
          r2: { state: Review.Waiting, author: 'Olena', own: true },
        },
        parts: {},
        description: null,
      },
    };

    expect(lines(view).forRecord('r1')?.notReviewed).toBe(true);
    expect(lines(view).forRecord('r1')?.reviewTitle).toBe('Not reviewed yet; written by Olena');
    expect(lines(view).forRecord('r2')?.reviewTitle).toBe('Not reviewed yet; you are the author');
    expect(lines(view, uk).forRecord('r1')?.reviewTitle).toBe('Ще не перевірено; автор: Olena');
    expect(lines(view).forRecord('r3')?.notReviewed).toBe(false);
    expect(lines(view).forRecord('r3')?.reviewTitle).toBeNull();
  });

  it('a review not known yet is neither not reviewed nor accepted: no line says either', () => {
    const view = {
      rebasing: true,
      written: { records: {}, parts: {}, description: null },
      review: { records: { r1: null }, parts: {}, description: null },
    };

    expect(lines(view).forRecord('r1')).toBeNull();
  });

  it("an own rejected record's line names who rejected it", () => {
    const view = {
      written: { records: { r1: line('rejected', 'Maria') }, parts: {}, description: null },
      review: {
        records: {
          r1: {
            state: Review.Rejected, author: 'Olena', own: true, note: 'Ні.',
          },
        },
        parts: {},
        description: null,
      },
    };

    const found = lines(view).forRecord('r1');
    expect(found?.text).toBe('<2026-11-27> · rejected · Maria');
    expect(found?.notReviewed).toBe(false);
  });

  it("a part's status and the description have their lines too", () => {
    const view = {
      written: { records: {}, parts: { births: line('accepted', 'Maria') }, description: line('changed', 'Olena') },
      review: {
        records: {},
        parts: { births: { state: Review.Waiting, author: 'Olena', own: true } },
        description: { state: Review.Waiting, author: 'Olena', own: false },
      },
    };

    const part = lines(view).forPart('births');
    expect(part?.text).toBe('<2026-11-27> · accepted · Maria');
    expect(part?.opens).toEqual({ item: HistoryItem.Status, id: 'births' });
    expect(part?.notReviewed).toBe(true);
    const description = lines(view).forDescription();
    expect(description?.text).toBe('<2026-11-27> · changed · Olena');
    expect(description?.opens).toEqual({ item: HistoryItem.Description, id: null });
    expect(description?.reviewTitle).toBe('Not reviewed yet; written by Olena');

    const here = lines({
      ...view, changedHere: { records: [], parts: ['births'], description: true },
    });

    expect(here.forPart('births')?.text).toBe('<2026-11-27> · accepted · Maria');
    expect(here.forDescription()?.text).toBe('<2026-11-27> · changed · Olena');
    const added = lines({ changedHere: { records: [], parts: ['new'], description: false } });
    expect(added.forPart('new')).toBeNull();
    expect(lines(view).forPart('other')).toBeNull();
  });

  it('a waiting item whose author is not known says only that it is not reviewed', () => {
    const view = {
      written: { records: { r1: line('created') }, parts: {}, description: null },
      review: {
        records: { r1: { state: Review.Waiting, author: null, own: false } },
        parts: {},
        description: null,
      },
    };

    expect(lines(view).forRecord('r1')?.reviewTitle).toBe('Not reviewed yet');
  });

  it('a review state this version does not know is not reviewed-waiting', () => {
    const view = {
      written: { records: { r1: line('created') }, parts: {}, description: null },
      review: { records: { r1: { state: 'parked', author: 'Olena', own: false } }, parts: {}, description: null },
    };

    expect(lines(view).forRecord('r1')?.notReviewed).toBe(false);
    expect(lines(view).forRecord('r1')?.reviewTitle).toBeNull();
  });

  it('a book the repository removed has no lines: its histories are gone with it', () => {
    const view = {
      bookRemoved: { note: null },
      written: { records: { r1: line('created') }, parts: { births: line('created') }, description: line('created') },
    };

    expect(lines(view).forRecord('r1')).toBeNull();
    expect(lines(view).forPart('births')).toBeNull();
    expect(lines(view).forDescription()).toBeNull();
  });

  it('a local book, no view, and an item with no line give none', () => {
    expect(new ItemLines(LOCAL, en, dates).forRecord('r1')).toBeNull();
    expect(new ItemLines(null, en, dates).forPart('births')).toBeNull();
    expect(new ItemLines(null, en, dates).forDescription()).toBeNull();
    expect(lines({}).forRecord('r1')).toBeNull();
  });

  it("the line is the one of who wrote the item, not the repository's last line; its address apart", () => {
    const view = {
      last: { records: { r1: line('accepted', 'Maria') }, parts: {}, description: null },
      written: {
        records: { r1: { ...line('changed', 'Ivan'), email: 'ivan@example.org' }, r2: line('created', 'Ivan') },
        parts: {},
        description: null,
      },
    };

    const found = lines(view).forRecord('r1');
    expect(found?.text).toBe('<2026-11-27> · changed · Ivan');
    expect([found?.when, found?.what, found?.who]).toEqual(['<2026-11-27>', 'changed', 'Ivan']);
    expect(found?.email).toBe('ivan@example.org');
    expect(found?.shortEmail).toBe('ivan@example.org');
    expect(found?.text.includes('@')).toBe(false);
    expect(found?.title.includes('@')).toBe(false);
    expect(lines(view).forRecord('r2')?.email).toBeNull();
    expect(lines(view).forRecord('r2')?.shortEmail).toBeNull();
  });

  it('a long address is shortened in the line, whole in email', () => {
    const email = 'olena_olexandrivna@gmail.com';
    const view = { written: { records: { r1: { ...line('changed'), email } }, parts: {}, description: null } };
    expect(lines(view).forRecord('r1')?.email).toBe(email);
    expect(lines(view).forRecord('r1')?.shortEmail).toBe('olena_olexand…@gmail.com');
  });

  it('with no written line there is no line, whatever the last line is', () => {
    const view = { last: { records: { r1: line('accepted') }, parts: {}, description: null } };
    expect(lines(view).forRecord('r1')).toBeNull();
  });

  it('what an open history is about, to ask again when it changes', () => {
    const record = { item: HistoryItem.Record, id: 'r1' };
    const before = linked({ last: { records: { r1: line('created') }, parts: {}, description: null } });
    const after = linked({ last: { records: { r1: line('accepted') }, parts: {}, description: null } });
    expect(ItemLines.lastOf(before, record)).toBe(ItemLines.lastOf(before, record));
    expect(ItemLines.lastOf(before, record)).not.toBe(ItemLines.lastOf(after, record));
    expect(ItemLines.lastOf(before, record)).not.toBe(ItemLines.lastOf(null, record));
    const status = { item: HistoryItem.Status, id: 'births' };
    const parts = linked({ last: { records: {}, parts: { births: line('changed') }, description: null } });
    expect(ItemLines.lastOf(before, status)).not.toBe(ItemLines.lastOf(parts, status));
    const description = { item: HistoryItem.Description, id: null };
    const described = linked({ last: { records: {}, parts: {}, description: line('accepted') } });

    expect(ItemLines.lastOf(before, description))
      .not.toBe(ItemLines.lastOf(described, description));
  });
});
