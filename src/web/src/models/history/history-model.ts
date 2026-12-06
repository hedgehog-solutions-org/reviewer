import type { Entry, Part } from '@typings/book';
import Enums from '@domain/enums';
import { HistoryAction, HistoryItem } from '@domain/history';
import type { HistoryEntry } from '@typings/history';
import { MarkedText } from '@domain/marked-text';
import type { Translator } from '@i18n/translator';
import type { HistoryTarget } from './item-lines';
import RecordNumber from '../record-number';

export interface HistoryRow {
  readonly entry: HistoryEntry;
  readonly unfolds: boolean;
  readonly suggested: boolean;
}

export interface HistoryHeading {
  readonly key: string;
  readonly values?: Readonly<Record<string, string>>;
  readonly record?: { readonly no: string | null; readonly title: string };
}

export interface KeyedRow {
  readonly key: string;
  readonly row: HistoryRow;
}

class HistoryModel {
  private static readonly ACTIONS: Readonly<Record<HistoryAction, string>> = {
    [HistoryAction.Created]: 'historyCreated',
    [HistoryAction.Changed]: 'historyChanged',
    [HistoryAction.Suggested]: 'historySuggested',
    [HistoryAction.Approved]: 'historyApproved',
    [HistoryAction.Accepted]: 'historyAccepted',
    [HistoryAction.Rejected]: 'historyRejected',
    [HistoryAction.Withdrawn]: 'historyWithdrawn',
    [HistoryAction.Outdated]: 'historyOutdated',
    [HistoryAction.Removed]: 'historyRemoved',
  };

  static action(entry: HistoryEntry, i18n: Translator): string {
    const action = Enums.parse(HistoryAction, entry.action);

    if (!action) {
      return entry.action;
    }

    const own = entry.selfApproved === true;

    if (action === HistoryAction.Approved && own) {
      return i18n.t('historyApprovedOwn');
    }

    if (action === HistoryAction.Accepted && own) {
      return i18n.t('historyAcceptedOwn');
    }

    return i18n.t(HistoryModel.ACTIONS[action]);
  }

  static when(at: string, i18n: Translator): string {
    const time = new Date(at);

    if (Number.isNaN(time.getTime())) {
      return at;
    }

    return new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(time);
  }

  static rows(entries: readonly HistoryEntry[]): readonly HistoryRow[] {
    return [...entries].reverse().map((entry) => ({
      entry,
      unfolds: entry.version !== undefined || !!entry.note || (entry.diff?.length ?? 0) > 0,
      suggested: Enums.parse(HistoryAction, entry.action) === HistoryAction.Suggested,
    }));
  }

  static keyed(rows: readonly HistoryRow[]): KeyedRow[] {
    const seen = new Map<string, number>();

    return rows.map((row) => {
      const base = `${row.entry.at}|${row.entry.action}`;
      const count = seen.get(base) ?? 0;
      seen.set(base, count + 1);

      return { key: count === 0 ? base : `${base}#${count}`, row };
    });
  }

  static partOf(target: HistoryTarget, entries: readonly Entry[]): string | null {
    if (target.item === HistoryItem.Status) {
      return target.id;
    }

    if (target.item !== HistoryItem.Record) {
      return null;
    }

    return entries.find((found) => found.record.id === target.id)?.part.id ?? null;
  }

  static spokenTitle(heading: HistoryHeading, i18n: Translator): string {
    const { record } = heading;

    if (!record) {
      return i18n.t(heading.key, heading.values);
    }

    const title = MarkedText.parse(record.title).map((segment) => segment.text).join('');

    return i18n.t(heading.key, { title: record.no === null ? title : `${record.no} · ${title}` });
  }

  static heading(
    target: HistoryTarget,
    entries: readonly Entry[],
    parts: readonly Part[],
  ): HistoryHeading {
    switch (target.item) {
      case HistoryItem.Status: {
        const part = parts.find((found) => found.id === target.id);

        return { key: 'historyOfStatus', values: { part: part?.title || target.id || '' } };
      }

      case HistoryItem.Description:
        return { key: 'historyOfDescription' };

      default: {
        const id = target.id ?? '';
        const found = entries.find((entry) => entry.record.id === id);

        if (!found) {
          return { key: 'historyOfRecord', values: { title: id } };
        }

        const key = found.part.fields[0]?.key;
        const title = (key === undefined ? undefined : found.record.fields[key]) || id;
        const no = RecordNumber.of(parts, id);

        return {
          key: 'historyOfRecord',
          values: { title: no === null ? title : `${no} · ${title}` },
          record: { no, title },
        };
      }
    }
  }
}

export default HistoryModel;
