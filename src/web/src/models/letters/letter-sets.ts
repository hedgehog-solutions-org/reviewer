export interface LetterKey {
  readonly code: string;
  readonly cap: string;
  readonly letter: string;
}

export interface LetterSet {
  readonly nameKey: string;
  readonly rows: readonly (readonly LetterKey[])[];
}

// WHY: the letter keys of a keyboard by where they sit, so that a key is the same in any layout.
const KEY_CAPS: readonly string[] = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

// WHY: how far each row of a keyboard stands to the right of the one above, in keys.
const ROW_SHIFTS: readonly number[] = [0, 0.3, 0.75];

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
};

const setOf = (nameKey: string, rows: readonly (readonly string[])[]): LetterSet => ({
  nameKey,
  rows: rows.map((letters, row) => letters.map((letter, column) => {
    const cap = KEY_CAPS[row]?.[column] ?? '';

    return { code: `Key${cap}`, cap, letter };
  })),
});

const keysOf = (set: LetterSet): LetterKey[] => set.rows.flat();

class LetterSets {
  static readonly EARLY_CYRILLIC = setOf('lettersEarlyCyrillic', [
    ['ѣ', 'ъ', 'ы', 'і', 'ѳ', 'ѵ', 'э', 'ё', 'є', 'ї'],
    ['ѡ', 'ѿ', 'ѕ', 'ѯ', 'ѱ', 'ѧ', 'ѫ', 'ꙗ', 'ѥ'],
    ['ѹ', 'ꙋ', 'ꙑ', 'ѩ', 'ѭ', 'ѻ', 'ҁ'],
  ]);

  // WHY: a letter with no capital of its own stays as it is under Shift.
  static capitalOf(letter: string): string {
    const capital = letter.toLocaleUpperCase();

    return [...capital].length === 1 ? capital : letter;
  }

  static letterOf(set: LetterSet, code: string, capital: boolean): string | null {
    const key = keysOf(set).find((each) => each.code === code);

    if (!key) {
      return null;
    }

    return capital ? LetterSets.capitalOf(key.letter) : key.letter;
  }

  // WHY: up and down go to the key of the next row nearest under it, as the rows stand.
  static step(set: LetterSet, code: string, arrow: string): string | null {
    const move = ARROWS[arrow];
    const row = set.rows.findIndex((keys) => keys.some((key) => key.code === code));
    const keys = set.rows[row];

    if (!move || !keys) {
      return null;
    }

    const column = keys.findIndex((key) => key.code === code);
    const [down, across] = move;
    const to = set.rows[row + down];

    if (!to || to.length === 0) {
      return null;
    }

    const shift = (ROW_SHIFTS[row] ?? 0) - (ROW_SHIFTS[row + down] ?? 0);
    const wanted = down === 0 ? column + across : Math.round(column + shift);

    return to[Math.max(0, Math.min(wanted, to.length - 1))]?.code ?? null;
  }
}

export default LetterSets;
