import { HistoryItem } from '@domain/history';
import BookDocument from '@domain/book';
import type { Field, Part } from '@typings/book';
import type { Translator } from '@i18n/translator';
import DiffLines from '@models/history/diff-lines';

export interface DescriptionRow {
  readonly key: string;
  readonly label: string;
  readonly before: string;
  readonly after: string;
}

export interface DescriptionText {
  readonly rows: DescriptionRow[];
  readonly words: string[];
}

type Values = Readonly<Record<string, unknown>>;

class DescriptionLines {
  private static readonly PARTS = 'parts';

  private static readonly ORDER = 'partOrder';

  static of(
    before: unknown,
    after: unknown,
    parts: readonly Part[],
    i18n: Translator,
  ): DescriptionText {
    const was = DescriptionLines.object(before);
    const now = DescriptionLines.object(after);
    const labels = DiffLines.labeller(HistoryItem.Description, null, parts, i18n);
    const values = DiffLines.values(i18n, parts);

    const side = (path: string, found: Values, key: string): string => {
      if (!(key in found)) {
        return DiffLines.ABSENT;
      }

      const value = found[key];

      if (key === 'fields' && Array.isArray(value)) {
        return DescriptionLines.fields(value, i18n);
      }

      return values(path, value) ?? DescriptionLines.text(value);
    };

    const rows: DescriptionRow[] = [];
    const special = [DescriptionLines.PARTS, DescriptionLines.ORDER];

    DescriptionLines.keys(was, now).filter((key) => !special.includes(key)).forEach((key) => {
      rows.push({
        key, label: labels(key), before: side(key, was, key), after: side(key, now, key),
      });
    });

    const wasParts = DescriptionLines.object(was[DescriptionLines.PARTS]);
    const nowParts = DescriptionLines.object(now[DescriptionLines.PARTS]);

    const title = (id: string): string => parts.find((found) => found.id === id)?.title
      || DescriptionLines.title(nowParts[id]) || DescriptionLines.title(wasParts[id]) || id;

    const added: string[] = [];
    const dropped: string[] = [];

    DescriptionLines.keys(wasParts, nowParts).forEach((id) => {
      if (!(id in wasParts)) {
        added.push(i18n.t('descriptionPartAdded', { part: title(id) }));

        return;
      }

      if (!(id in nowParts)) {
        dropped.push(i18n.t('descriptionPartDropped', { part: title(id) }));

        return;
      }

      const a = DescriptionLines.object(wasParts[id]);
      const b = DescriptionLines.object(nowParts[id]);

      DescriptionLines.keys(a, b).forEach((key) => {
        const path = `${DescriptionLines.PARTS}.${id}.${key}`;

        rows.push({
          key: path,
          label: `${title(id)} · ${labels(path).split(' · ').slice(1).join(' · ')}`,
          before: side(path, a, key),
          after: side(path, b, key),
        });
      });
    });

    const words = [...added, ...dropped];
    const { ORDER } = DescriptionLines;
    const order = DescriptionLines.reordered(was[ORDER], now[ORDER]);

    if (order) {
      words.push(i18n.t('descriptionPartsOrder', { parts: order.map(title).join(', ') }));
    }

    return { rows, words };
  }

  private static reordered(before: unknown, after: unknown): string[] | null {
    if (!Array.isArray(before) || !Array.isArray(after)) {
      return null;
    }

    const ids = (list: readonly unknown[]): string[] => list.filter((id): id is string => typeof id === 'string');
    const was = ids(before);
    const now = ids(after);

    const common = (list: readonly string[], other: readonly string[]): string[] => (
      list.filter((id) => other.includes(id)));

    const a = common(was, now);
    const b = common(now, was);

    return a.some((id, n) => id !== b[n]) ? now : null;
  }

  private static fields(value: readonly unknown[], i18n: Translator): string {
    return value.map((field) => (DescriptionLines.isField(field)
      ? BookDocument.fieldLabel(field, i18n.language) || field.key
      : DescriptionLines.text(field))).join(', ');
  }

  private static isField(value: unknown): value is Field {
    const { key, label } = DescriptionLines.object(value);

    return typeof key === 'string' && typeof label === 'object' && label !== null;
  }

  private static title(value: unknown): string {
    const { title } = DescriptionLines.object(value);

    return typeof title === 'string' ? title : '';
  }

  private static text(value: unknown): string {
    if (typeof value === 'string') {
      return value;
    }

    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }

    if (Array.isArray(value) && value.every((item) => typeof item !== 'object' || item === null)) {
      return value.map((item) => DescriptionLines.text(item)).join(', ');
    }

    return value === undefined || value === null ? '' : JSON.stringify(value);
  }

  private static keys(a: Values, b: Values): string[] {
    return [...Object.keys(a), ...Object.keys(b).filter((key) => !(key in a))];
  }

  private static object(value: unknown): Values {
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Values : {};
  }
}

export default DescriptionLines;
