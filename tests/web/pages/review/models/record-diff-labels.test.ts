import { describe, expect, it } from 'vitest';

import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import RecordDiffLabels from '@pages/review/models/record-diff-labels';
import { t } from '../../../support/words';

describe('RecordDiffLabels', () => {
  it("a record's own values are named as labels in both languages, never as bare keys", () => {
    expect(RecordDiffLabels.of(new Translator(Language.English))).toEqual({
      no: t('recordNumber'),
      date: t('recordDate'),
      type: t('recordType'),
      year: t('recordYear'),
      scans: t('recordScans'),
    });

    const uk = new Translator(Language.Ukrainian);

    expect(RecordDiffLabels.of(uk)).toEqual({
      no: uk.t('recordNumber'),
      date: uk.t('recordDate'),
      type: uk.t('recordType'),
      year: uk.t('recordYear'),
      scans: uk.t('recordScans'),
    });
  });
});
