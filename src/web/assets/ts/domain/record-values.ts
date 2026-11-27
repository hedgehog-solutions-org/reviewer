// The values of one record, read and written by key: "no", "date" or "fields.<key>".
import Enums from '../core/enums.js';
import { type BookRecord, type Field, RecordKey } from './book.js';

const FIELD_PREFIX = 'fields.';

export default class RecordValues {
  constructor(private readonly record: BookRecord) {}

  static fieldKey(field: Field): string {
    return FIELD_PREFIX + field.key;
  }

  get(key: string): string {
    const onRecord = Enums.parse(RecordKey, key);
    if (onRecord) return this.record[onRecord] ?? '';
    return this.record.fields[key.slice(FIELD_PREFIX.length)] ?? '';
  }

  // An empty value is no value: its key goes.
  set(key: string, text: string): void {
    const onRecord = Enums.parse(RecordKey, key);
    if (onRecord) {
      if (text) this.record[onRecord] = text;
      else delete this.record[onRecord];
      return;
    }
    const name = key.slice(FIELD_PREFIX.length);
    if (text) this.record.fields[name] = text;
    else delete this.record.fields[name];
  }
}
