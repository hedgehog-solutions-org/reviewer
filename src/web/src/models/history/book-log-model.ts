import type BookDocument from '@domain/book';
import Enums from '@domain/enums';
import { HistoryItem } from '@domain/history';
import type { LogEntry } from '@typings/history';
import type { Translator } from '@i18n/translator';
import HistoryModel from './history-model';
import RecordNumber from '../record-number';

export interface LogRow {
  readonly when: string;
  readonly what: string;
  readonly about: string;
  readonly no: string | null;
  readonly title: string | null;
  readonly who: string;
  readonly email: string | null;
  readonly record: string | null;
  readonly inBook: boolean;
}

export interface ScrollBox {
  readonly scrollTop: number;
  readonly clientHeight: number;
  readonly scrollHeight: number;
}

class BookLogModel {
  static readonly NEAR = 200;

  constructor(
    private readonly document: BookDocument | null,
    private readonly i18n: Translator,
    private readonly when: (iso: string) => string,
  ) {}

  row(entry: LogEntry): LogRow {
    const item = Enums.parse(HistoryItem, entry.item);
    const record = item === HistoryItem.Record ? entry.record ?? null : null;
    const place = record === null ? -1 : this.document?.indexOf(record) ?? -1;

    const no = record === null || place < 0
      ? null : RecordNumber.of(this.document?.parts ?? [], record);

    const title = record === null ? null : this.title(entry, place);
    let about = this.about(entry, item);

    if (title !== null) {
      about = no === null ? title : `${no} · ${title}`;
    }

    return {
      when: this.when(entry.at),
      what: HistoryModel.action(entry, this.i18n),
      about,
      no,
      title,
      who: entry.by,
      email: entry.email ?? null,
      record,
      inBook: place >= 0,
    };
  }

  private title(entry: LogEntry, place: number): string | null {
    return entry.title || (place < 0 ? null : this.recordTitle(place));
  }

  private about(entry: LogEntry, item: HistoryItem | undefined): string {
    const { i18n } = this;

    switch (item) {
      case HistoryItem.Record:
        return i18n.t('logRecordUnknown');

      case HistoryItem.Status: {
        const id = entry.part ?? '';

        return i18n.t('logStatus', { part: this.document?.part(id)?.title || id });
      }

      case HistoryItem.Description:
        return i18n.t('logDescription');
      default:
        return entry.item;
    }
  }

  private recordTitle(place: number): string {
    const found = this.document?.entries[place];

    if (!found) {
      return '';
    }

    const key = found.part.fields[0]?.key;

    return (key === undefined ? undefined : found.record.fields[key]) || found.record.id;
  }

  static move(current: number, count: number, key: string): number | null {
    if (count <= 0) {
      return null;
    }

    switch (key) {
      case 'ArrowDown': return Math.min(current + 1, count - 1);
      case 'ArrowUp': return Math.max(current - 1, 0);
      case 'Home': return 0;
      case 'End': return count - 1;
      default: return null;
    }
  }

  static nextAfter(count: number, next: string | null, asked: string | null): string | null {
    return count === 0 || next === asked ? null : next;
  }

  static wantsMore(box: ScrollBox, next: string | null): boolean {
    if (next === null) {
      return false;
    }

    const left = box.scrollHeight - box.scrollTop - box.clientHeight;

    return left <= BookLogModel.NEAR;
  }
}

export default BookLogModel;
