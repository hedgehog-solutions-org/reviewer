import { describe, expect, it } from 'vitest';

import type { HistoryEntry } from '@typings/history';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import EntryDetail, { DetailValueKind } from '@pages/review/models/entry-detail';

const en = new Translator();
const labels = (path: string): string => `L:${path}`;
const values = (): string | null => null;

const entry = (more: Partial<HistoryEntry> = {}): HistoryEntry => ({
  at: '2026-11-27T12:00:00.000Z', by: 'Olena', email: 'olena@example.org', action: 'changed', ...more,
});

const detail = (more: Partial<HistoryEntry>, suggested = false, i18n = en) => (
  EntryDetail.of(entry(more), suggested, labels, values, i18n));

describe('EntryDetail', () => {
  it('an entry with nothing beyond its row unfolds to nothing', () => {
    expect(detail({})).toEqual({
      version: null, note: null, proposed: null, rows: [],
    });
  });

  it('the version is said in the interface\'s words, in each language', () => {
    expect(detail({ version: 3 }).version).toBe(en.t('historyVersion', { version: 3 }));
    const uk = new Translator(Language.Ukrainian);
    expect(detail({ version: 3 }, false, uk).version).toBe(uk.t('historyVersion', { version: 3 }));
    expect(detail({ version: 3 }, false, uk).version).not.toBe(detail({ version: 3 }).version);
  });

  it('version zero is still a version', () => {
    expect(detail({ version: 0 }).version).toBe(en.t('historyVersion', { version: 0 }));
  });

  it("the moderator's note is given as it was written, and an empty one is none", () => {
    expect(detail({ note: 'No <b>scan</b>' }).note).toBe('No <b>scan</b>');
    expect(detail({ note: '' }).note).toBeNull();
  });

  it('an empty list of changes shows nothing, even for a suggestion', () => {
    expect(detail({ diff: [] }, true)).toEqual({
      version: null, note: null, proposed: null, rows: [],
    });
  });

  it('what the change changed is a row of label, before and after, in the order given', () => {
    const { rows } = detail({
      diff: [{ path: 'year', before: 1946, after: 1947 }, { path: 'x-source', before: 'a' }],
    });

    expect(rows.map((row) => [row.key, row.label, row.before.text, row.after.text])).toEqual([
      ['year', 'L:year', '1946', '1947'],
      ['x-source', 'L:x-source', 'a', '—'],
    ]);
  });

  it('the words given for a side are the ones shown', () => {
    const said = EntryDetail.of(
      entry({ diff: [{ path: 'status', before: 'done' }] }),
      false,
      labels,
      (path, value) => (path === 'status' ? `said ${String(value)}` : null),
      en,
    );

    expect(said.rows[0]?.before.text).toBe('said done');
  });

  it('a side the key is absent on is marked absent, so that it is not drawn as a value', () => {
    const [row] = detail({ diff: [{ path: 'date', after: '1946' }] }).rows;
    expect(row?.before).toEqual({ kind: DetailValueKind.Absent, text: '—' });
  });

  it('the date and a record\'s fields carry doubt marks, so that they are drawn as the transcript draws them', () => {
    const { rows } = detail({
      diff: [
        { path: 'date', after: '11.__01__.1946' },
        { path: 'fields.child', before: 'Дунай __Володя__' },
      ],
    });

    expect(rows[0]?.after).toEqual({ kind: DetailValueKind.Marked, text: '11.__01__.1946' });
    expect(rows[1]?.before).toEqual({ kind: DetailValueKind.Marked, text: 'Дунай __Володя__' });
  });

  it('every other key is plain text, whatever marks its text holds', () => {
    const { rows } = detail({ diff: [{ path: 'title', before: 'a __b__' }, { path: 'dated', before: 'x' }] });
    expect(rows[0]?.before).toEqual({ kind: DetailValueKind.Plain, text: 'a __b__' });
    expect(rows[1]?.before.kind).toBe(DetailValueKind.Plain);
  });

  it('a suggestion says its changes are what was proposed; any other entry does not', () => {
    const diff = [{ path: 'year', after: 1947 }];
    expect(detail({ diff }, true).proposed).toBe(en.t('historyProposed'));
    expect(detail({ diff }, false).proposed).toBeNull();
  });
});
