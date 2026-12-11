import { describe, expect, it } from 'vitest';

import Enums from '@domain/enums';

enum Colour {
  Red = 'red',
  Blue = 'blue',
}

enum Step {
  One = 1,
  Two = 2,
}

describe('Enums', () => {
  describe('a value from outside the code is taken into an enum', () => {
    it('becomes the member whose value it is', () => {
      expect(Enums.parse(Colour, 'blue')).toBe(Colour.Blue);
    });

    it('becomes nothing when no member has that value', () => {
      expect(Enums.parse(Colour, 'green')).toBeUndefined();
      expect(Enums.parse(Colour, undefined)).toBeUndefined();
      expect(Enums.parse(Colour, 'Red')).toBeUndefined();
    });

    it('is matched exactly, so a number is not its digits as text', () => {
      expect(Enums.parse(Step, 2)).toBe(Step.Two);
      expect(Enums.parse(Step, '2')).toBeUndefined();
    });
  });
});
