import BookDocument, { PartStatus } from '@domain/book';
import type { Part } from '@typings/book';
import Enums from '@domain/enums';
import { HistoryItem } from '@domain/history';
import type { DiffLine } from '@typings/history';
import type { DiffRow } from '@domain/record-diff';
import type { Translator } from '@i18n/translator';

class DiffLines {
  static readonly ABSENT = '—';

  private static readonly RECORD_KEYS: Readonly<Record<string, string>> = {
    no: 'recordNumber',
    date: 'recordDate',
    type: 'recordType',
    year: 'recordYear',
    scans: 'recordScans',
    part: 'recordPart',
  };

  private static readonly HEADER_KEYS: Readonly<Record<string, string>> = {
    title: 'detailsLabelTitle',
    place: 'detailsLabelPlace',
    description: 'detailsLabelDescription',
    yearFrom: 'detailsLabelYearFrom',
    yearTo: 'detailsLabelYearTo',
    language: 'detailsLabelLanguage',
    license: 'detailsLabelLicense',
    licenseUrl: 'detailsLabelLicenseUrl',
    archive: 'detailsLabelArchive',
    authors: 'detailsSectionAuthors',
    scanSource: 'detailsScanSource',
    parts: 'detailsSectionParts',
  };

  private static readonly PART_KEYS: Readonly<Record<string, string>> = {
    title: 'detailsLabelTitle',
    place: 'detailsLabelPlace',
    yearFrom: 'detailsLabelYearFrom',
    yearTo: 'detailsLabelYearTo',
    fields: 'diffFields',
    status: 'changeStatus',
  };

  private static readonly FIELD_PREFIX = 'fields.';

  private static readonly PART_PREFIX = 'parts.';

  static rows(
    lines: readonly DiffLine[],
    labels: (path: string) => string,
    values: (path: string, value: unknown) => string | null = () => null,
  ): DiffRow[] {
    const side = (line: DiffLine, present: boolean, value: unknown): string => (
      present ? values(line.path, value) ?? DiffLines.text(value) : DiffLines.ABSENT);

    return lines.map((line) => ({
      key: line.path,
      label: labels(line.path),
      before: side(line, 'before' in line, line.before),
      after: side(line, 'after' in line, line.after),
      changed: true,
      hint: null,
    }));
  }

  static absent(text: string): boolean {
    return text === DiffLines.ABSENT;
  }

  static labeller(
    item: HistoryItem,
    part: string | null,
    parts: readonly Part[],
    i18n: Translator,
  ): (path: string) => string {
    const known = (keys: Readonly<Record<string, string>>, key: string): string | null => {
      const found = keys[key];

      return found === undefined ? null : i18n.t(found);
    };

    const title = (id: string): string => parts.find((found) => found.id === id)?.title || id;

    switch (item) {
      case HistoryItem.Record: {
        const fields = parts.find((found) => found.id === part)?.fields ?? [];

        return (path) => {
          if (path.startsWith(DiffLines.FIELD_PREFIX)) {
            const key = path.slice(DiffLines.FIELD_PREFIX.length);
            const field = fields.find((found) => found.key === key);

            return field ? BookDocument.fieldLabel(field, i18n.language) : key;
          }

          return known(DiffLines.RECORD_KEYS, path) ?? path;
        };
      }

      case HistoryItem.Status:
        return (path) => (path === 'status' ? i18n.t('changeStatus') : path);

      default:
        return (path) => {
          if (!path.startsWith(DiffLines.PART_PREFIX)) {
            return known(DiffLines.HEADER_KEYS, path) ?? path;
          }

          const [id = '', ...rest] = path.slice(DiffLines.PART_PREFIX.length).split('.');

          if (rest.length === 0) {
            return i18n.t('diffPart', { part: title(id) });
          }

          const key = rest.join('.');

          return `${title(id)} · ${known(DiffLines.PART_KEYS, key) ?? key}`;
        };
    }
  }

  static values(
    i18n: Translator,
    parts: readonly Part[] = [],
  ): (path: string, value: unknown) => string | null {
    const title = (id: unknown): string => (typeof id === 'string'
      ? parts.find((found) => found.id === id)?.title || id
      : DiffLines.text(id));

    const ids = (value: unknown): string | null => (Array.isArray(value) ? value.map(title).join(', ') : null);

    return (path, value) => {
      if (path === 'status') {
        const status = Enums.parse(PartStatus, value);

        return status ? i18n.t(status) : null;
      }

      if (path === 'part') {
        return title(value);
      }

      if (path === 'parts' || path === 'partOrder') {
        return ids(value);
      }

      if (path === 'authors' && Array.isArray(value)) {
        return value.map((author) => DiffLines.authorName(author)).join(', ');
      }

      const part = DiffLines.wholePart(path);

      if (part !== null && typeof value === 'object' && value !== null) {
        const own = (value as Readonly<Record<string, unknown>>).title;

        return typeof own === 'string' && own ? own : title(part);
      }

      return null;
    };
  }

  private static wholePart(path: string): string | null {
    if (!path.startsWith(DiffLines.PART_PREFIX)) {
      return null;
    }

    const rest = path.slice(DiffLines.PART_PREFIX.length);

    return rest && !rest.includes('.') ? rest : null;
  }

  private static authorName(author: unknown): string {
    const name = typeof author === 'object' && author !== null
      ? (author as Readonly<Record<string, unknown>>).name
      : undefined;

    return typeof name === 'string' ? name : DiffLines.text(author);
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

    if (Array.isArray(value) && value.every((item) => typeof item !== 'object' || item === null)) {
      return value.map((item) => DiffLines.text(item)).join(', ');
    }

    return JSON.stringify(value);
  }
}

export default DiffLines;
