import type { Translator } from '@i18n/translator';

export default class RecordDiffLabels {
  static of(i18n: Translator): Readonly<Record<string, string>> {
    return {
      no: i18n.t('recordNumber'),
      date: i18n.t('recordDate'),
      type: i18n.t('recordType'),
      year: i18n.t('recordYear'),
      scans: i18n.t('recordScans'),
    };
  }
}
