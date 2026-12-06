import type { Field } from '@typings/book';
import BookDocument from './book';

export type Content = Readonly<Record<string, unknown>>;

export enum ValueKind {
  Absent = 'absent',
  Empty = 'empty',
  Text = 'text',
  Number = 'number',
  Boolean = 'boolean',
  List = 'list',
  Other = 'other',
}

export interface DiffRow {
  readonly key: string;
  readonly label: string;
  readonly before: string;
  readonly after: string;
  readonly changed: boolean;
  readonly hint: readonly [ValueKind, ValueKind] | null;
}

const FIELD_PREFIX = 'fields.';

const HEADER_PREFIX = 'header.';

class RecordDiff {
  private static readonly OWN: readonly string[] = ['no', 'date', 'type', 'year', 'scans'];

  private static readonly NOT_ROWS: readonly string[] = ['id', 'fields'];

  static between(
    before: Content | null,
    after: Content | null,
    fields: readonly Field[],
    language: string,
    ownLabels: Readonly<Record<string, string>> = {},
  ): DiffRow[] {
    if (before === null && after === null) {
      return [];
    }

    const own = RecordDiff.OWN
      .filter((key) => before?.[key] !== undefined || after?.[key] !== undefined)
      .map((key) => RecordDiff.row(key, ownLabels[key] ?? key, before?.[key], after?.[key]));

    const beforeFields = RecordDiff.fields(before);
    const afterFields = RecordDiff.fields(after);

    const declared = fields.map((field) => RecordDiff.row(
      FIELD_PREFIX + field.key,
      BookDocument.fieldLabel(field, language),
      beforeFields[field.key],
      afterFields[field.key],
    ));

    const known = new Set(fields.map((field) => field.key));

    const others = Array.from(new Set([...Object.keys(afterFields), ...Object.keys(beforeFields)]))
      .filter((key) => !known.has(key))
      .map((key) => RecordDiff.row(FIELD_PREFIX + key, key, beforeFields[key], afterFields[key]));

    const extra = RecordDiff.keys(after, before)
      .filter((key) => !RecordDiff.OWN.includes(key) && !RecordDiff.NOT_ROWS.includes(key))
      .map((key) => RecordDiff.row(key, key, before?.[key], after?.[key]));

    return [...own, ...declared, ...others, ...extra];
  }

  static header(before: unknown, after: unknown): DiffRow[] {
    const was = RecordDiff.isObject(before) ? before : null;
    const now = RecordDiff.isObject(after) ? after : null;

    return RecordDiff.keys(was, now)
      .filter((key) => !RecordDiff.equal(was?.[key], now?.[key]))
      .map((key) => {
        const a = RecordDiff.json(was?.[key]);
        const b = RecordDiff.json(now?.[key]);

        return {
          key: HEADER_PREFIX + key,
          label: key,
          before: a,
          after: b,
          changed: true,
          hint: a === b ? [RecordDiff.kind(was?.[key]), RecordDiff.kind(now?.[key])] : null,
        };
      });
  }

  // WHY: mirrors equal_records in src/reviewer/domain/changes.py; keep the two in step.
  static equal(a: unknown, b: unknown): boolean {
    if (RecordDiff.isObject(a) && RecordDiff.isObject(b)) {
      const keys = Object.keys(a);
      const others = new Set(Object.keys(b));

      return keys.length === others.size
        && keys.every((key) => others.has(key) && RecordDiff.equal(a[key], b[key]));
    }

    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((item, index) => RecordDiff.equal(item, b[index]));
    }

    return a === b;
  }

  static changed(rows: readonly DiffRow[]): DiffRow[] {
    return rows.filter((row) => row.changed);
  }

  private static row(key: string, label: string, was: unknown, now: unknown): DiffRow {
    const before = RecordDiff.shown(was);
    const after = RecordDiff.shown(now);
    const changed = !RecordDiff.equal(was, now);

    const hint: readonly [ValueKind, ValueKind] | null = changed && before === after
      ? [RecordDiff.kind(was), RecordDiff.kind(now)]
      : null;

    return {
      key, label, before, after, changed, hint,
    };
  }

  private static shown(value: unknown): string {
    if (!Array.isArray(value)) {
      return RecordDiff.text(value);
    }

    return value.map((item) => RecordDiff.text(item)).join(', ');
  }

  private static kind(value: unknown): ValueKind {
    if (value === undefined) {
      return ValueKind.Absent;
    }

    if (value === '' || (Array.isArray(value) && value.length === 0)) {
      return ValueKind.Empty;
    }

    if (typeof value === 'string') {
      return ValueKind.Text;
    }

    if (typeof value === 'number') {
      return ValueKind.Number;
    }

    if (typeof value === 'boolean') {
      return ValueKind.Boolean;
    }

    return Array.isArray(value) ? ValueKind.List : ValueKind.Other;
  }

  private static isObject(value: unknown): value is Readonly<Record<string, unknown>> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private static keys(first: Content | null, second: Content | null): string[] {
    return Array.from(new Set([...Object.keys(first ?? {}), ...Object.keys(second ?? {})]));
  }

  private static json(value: unknown): string {
    if (value === undefined) {
      return '';
    }

    return typeof value === 'string' ? value : JSON.stringify(value);
  }

  private static fields(content: Content | null): Readonly<Record<string, unknown>> {
    const fields = content?.fields;

    return RecordDiff.isObject(fields) ? fields : {};
  }

  private static text(value: unknown): string {
    if (value === undefined || value === null) {
      return '';
    }

    if (typeof value === 'string') {
      return value;
    }

    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }

    return JSON.stringify(value);
  }
}

export default RecordDiff;
