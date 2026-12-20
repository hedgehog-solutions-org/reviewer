import type { SaveResult } from '@typings/save-result';

export interface EditedValue {
  readonly changed: boolean;
  readonly focused: boolean;
}

export interface Restorable {
  readonly focused: boolean;
  focusAtEnd(): void;
}

export interface FocusTarget {
  closest(selector: string): unknown;
}

class PendingEdits {
  // WHY: a value left for these is not done with: the table of letters gives it the focus back.
  static readonly ACTION_AREAS = '.repository-bar, .dialog, .letters';

  static savesOnLeaving(target: FocusTarget | null): boolean {
    return target === null || target.closest(PendingEdits.ACTION_AREAS) === null;
  }

  static restore(value: Restorable): void {
    if (!value.focused) {
      value.focusAtEnd();
    }
  }

  static pending<T extends EditedValue>(values: readonly T[]): T[] {
    const changed = values.filter((value) => value.changed);
    const focused = changed.filter((value) => value.focused);

    return [...focused, ...changed.filter((value) => !value.focused)];
  }

  static async mayLeave<T>(
    values: readonly T[],
    save: (value: T) => Promise<SaveResult>,
    restore: (value: T) => void,
    ask: (reason: string) => Promise<boolean>,
    discard: (values: readonly T[]) => void,
  ): Promise<boolean> {
    let refused = -1;

    const result = await PendingEdits.saveAll(values, async (value) => {
      const saved = await save(value);

      if (!saved.ok) {
        refused = values.indexOf(value);
      }

      return saved;
    }, restore);

    if (result.ok) {
      return true;
    }

    if (!await ask(result.reason ?? '')) {
      return false;
    }

    discard(values.slice(Math.max(refused, 0)));

    return true;
  }

  static async saveAll<T>(
    values: readonly T[],
    save: (value: T) => Promise<SaveResult>,
    restore: (value: T) => void,
  ): Promise<SaveResult> {
    return values.reduce<Promise<SaveResult>>(async (before, value) => {
      const result = await before;

      if (!result.ok) {
        return result;
      }

      const saved = await save(value);

      if (!saved.ok) {
        restore(value);
      }

      return saved;
    }, Promise.resolve({ ok: true }));
  }
}

export default PendingEdits;
