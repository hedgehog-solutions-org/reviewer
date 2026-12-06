import BookDocument, { type Field } from '@domain/book';
import RecordValues from '@domain/record-values';

export interface RecordLine {
  readonly key: string;
  readonly name: string;
  readonly main: boolean;
  readonly placeholder: string;
}

class RecordLines {
  static readonly NO_VALUE = '—';

  static of(fields: readonly Field[], language: string): RecordLine[] {
    return fields.map((field, n) => {
      const name = BookDocument.fieldLabel(field, language);
      const main = n === 0;

      return {
        key: RecordValues.fieldKey(field),
        name,
        main,
        placeholder: main ? name : RecordLines.NO_VALUE,
      };
    });
  }
}

export default RecordLines;
