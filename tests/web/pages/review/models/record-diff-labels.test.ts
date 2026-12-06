import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import RecordDiffLabels from '@pages/review/models/record-diff-labels';

describe('RecordDiffLabels', () => {
  it("a record's own values are named as labels in both languages, never as bare keys", () => {
    expect(RecordDiffLabels.of(new Translator(Language.English))).toEqual({
      no: 'Number', date: 'Date', type: 'Type', year: 'Year', scans: 'Scans',
    });

    expect(RecordDiffLabels.of(new Translator(Language.Ukrainian))).toEqual({
      no: 'Номер', date: 'Дата', type: 'Тип', year: 'Рік', scans: 'Скани',
    });
  });
});
