import type { HistoryEntry } from '@typings/history';
import type { Translator } from '@i18n/translator';
import DiffLines from '@models/history/diff-lines';

export enum DetailValueKind {
  Absent = 'absent',
  Marked = 'marked',
  Plain = 'plain',
}

export interface DetailValue {
  readonly kind: DetailValueKind;
  readonly text: string;
}

export interface DetailRow {
  readonly key: string;
  readonly label: string;
  readonly before: DetailValue;
  readonly after: DetailValue;
}

export interface EntryDetailView {
  readonly version: string | null;
  readonly note: string | null;
  readonly proposed: string | null;
  readonly rows: readonly DetailRow[];
}

class EntryDetail {
  private static readonly MARKED = 'date';

  private static readonly MARKED_PREFIX = 'fields.';

  static of(
    entry: HistoryEntry,
    suggested: boolean,
    labels: (path: string) => string,
    values: (path: string, value: unknown) => string | null,
    i18n: Translator,
  ): EntryDetailView {
    const rows = entry.diff && entry.diff.length > 0
      ? DiffLines.rows(entry.diff, labels, values).map((row) => ({
        key: row.key,
        label: row.label,
        before: EntryDetail.side(row.key, row.before),
        after: EntryDetail.side(row.key, row.after),
      }))
      : [];

    return {
      version: entry.version === undefined ? null : i18n.t('historyVersion', { version: entry.version }),
      note: entry.note || null,
      proposed: suggested && rows.length > 0 ? i18n.t('historyProposed') : null,
      rows,
    };
  }

  private static side(path: string, text: string): DetailValue {
    if (DiffLines.absent(text)) {
      return { kind: DetailValueKind.Absent, text };
    }

    const marked = path === EntryDetail.MARKED || path.startsWith(EntryDetail.MARKED_PREFIX);

    return { kind: marked ? DetailValueKind.Marked : DetailValueKind.Plain, text };
  }
}

export default EntryDetail;
