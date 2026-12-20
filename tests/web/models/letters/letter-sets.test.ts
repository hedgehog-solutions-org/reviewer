import { describe, expect, it } from 'vitest';
import LetterSets from '@models/letters/letter-sets';

const SET = LetterSets.EARLY_CYRILLIC;
const YAT = 'ѣ';
const CAPITAL_YAT = 'Ѣ';
const FITA = 'ѳ';
const KOPPA = 'ҁ';
const UK_LETTER = 'ї';
const LATIN = 'q';

const ROWS = [
  ['ѣ', 'ъ', 'ы', 'і', 'ѳ', 'ѵ', 'э', 'ё', 'є', 'ї'],
  ['ѡ', 'ѿ', 'ѕ', 'ѯ', 'ѱ', 'ѧ', 'ѫ', 'ꙗ', 'ѥ'],
  ['ѹ', 'ꙋ', 'ꙑ', 'ѩ', 'ѭ', 'ѻ', 'ҁ'],
];

const CAPS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];

describe('LetterSets', () => {
  it('the early Cyrillic letters sit on the three rows of letter keys, by the key, Q to M', () => {
    expect(SET.rows.map((keys) => keys.map((key) => key.letter))).toEqual(ROWS);
    expect(SET.rows.map((keys) => keys.map((key) => key.cap).join(''))).toEqual(CAPS);
    expect(SET.rows.flat().map((key) => key.code)).toEqual(CAPS.join('').split('').map((cap) => `Key${cap}`));
  });

  it('a key gives its letter by where it sits, whatever the layout writes on it', () => {
    expect(LetterSets.letterOf(SET, 'KeyQ', false)).toBe(YAT);
    expect(LetterSets.letterOf(SET, 'KeyT', false)).toBe(FITA);
    expect(LetterSets.letterOf(SET, 'KeyM', false)).toBe(KOPPA);
    expect(LetterSets.letterOf(SET, 'KeyP', false)).toBe(UK_LETTER);
  });

  it('with Shift a key gives its capital', () => {
    expect(LetterSets.letterOf(SET, 'KeyQ', true)).toBe(CAPITAL_YAT);
  });

  it('every letter has a capital of one character of its own', () => {
    SET.rows.flat().forEach(({ letter }) => {
      const capital = LetterSets.capitalOf(letter);
      expect(capital, letter).not.toBe(letter);
      expect([...capital], letter).toHaveLength(1);
      expect(capital.toLocaleLowerCase(), letter).toBe(letter);
    });
  });

  it('a letter that has no capital stays as it is', () => {
    expect(LetterSets.capitalOf('ß')).toBe('ß');
    expect(LetterSets.capitalOf('-')).toBe('-');
  });

  it('a key with no letter, or no letter key, gives nothing', () => {
    expect(LetterSets.letterOf(SET, 'Digit1', false)).toBeNull();
    expect(LetterSets.letterOf(SET, 'Space', true)).toBeNull();
    expect(LetterSets.letterOf(SET, LATIN, false)).toBeNull();
  });

  describe('the arrows', () => {
    it('left and right go along a row, and stop at its ends', () => {
      expect(LetterSets.step(SET, 'KeyW', 'ArrowLeft')).toBe('KeyQ');
      expect(LetterSets.step(SET, 'KeyW', 'ArrowRight')).toBe('KeyE');
      expect(LetterSets.step(SET, 'KeyQ', 'ArrowLeft')).toBe('KeyQ');
      expect(LetterSets.step(SET, 'KeyP', 'ArrowRight')).toBe('KeyP');
    });

    it('down and up go to the nearest key of the next row, as on a keyboard', () => {
      expect(LetterSets.step(SET, 'KeyQ', 'ArrowDown')).toBe('KeyA');
      expect(LetterSets.step(SET, 'KeyE', 'ArrowDown')).toBe('KeyD');
      expect(LetterSets.step(SET, 'KeyS', 'ArrowDown')).toBe('KeyX');
      expect(LetterSets.step(SET, 'KeyX', 'ArrowUp')).toBe('KeyS');
      expect(LetterSets.step(SET, 'KeyA', 'ArrowUp')).toBe('KeyQ');
    });

    it('down from the end of a longer row goes to the end of the shorter one', () => {
      expect(LetterSets.step(SET, 'KeyP', 'ArrowDown')).toBe('KeyL');
      expect(LetterSets.step(SET, 'KeyL', 'ArrowDown')).toBe('KeyM');
    });

    it('nothing is above the top row nor below the bottom one, and other keys move nowhere', () => {
      expect(LetterSets.step(SET, 'KeyQ', 'ArrowUp')).toBeNull();
      expect(LetterSets.step(SET, 'KeyM', 'ArrowDown')).toBeNull();
      expect(LetterSets.step(SET, 'KeyQ', 'Home')).toBeNull();
      expect(LetterSets.step(SET, 'Digit1', 'ArrowDown')).toBeNull();
    });
  });
});
