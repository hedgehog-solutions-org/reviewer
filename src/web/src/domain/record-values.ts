import type { BookRecord, Field } from '@typings/book';
import Enums from './enums';
import { RecordKey } from './book';

const FIELD_PREFIX = 'fields.';

class RecordValues {
  constructor(private readonly record: BookRecord) {}

  static fieldKey(field: Field): string {
    return FIELD_PREFIX + field.key;
  }

  get(key: string): string {
    const onRecord = Enums.parse(RecordKey, key);

    if (onRecord) {
      return this.record[onRecord] ?? '';
    }

    return this.record.fields[key.slice(FIELD_PREFIX.length)] ?? '';
  }

  set(key: string, text: string): void {
    const onRecord = Enums.parse(RecordKey, key);

    if (onRecord) {
      if (text) {
        this.record[onRecord] = text;
      } else {
        delete this.record[onRecord];
      }

      return;
    }

    const name = key.slice(FIELD_PREFIX.length);

    if (text) {
      this.record.fields[name] = text;
    } else {
      delete this.record.fields[name];
    }
  }
}

export default RecordValues;
