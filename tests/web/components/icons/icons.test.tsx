import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import Check from '@components/icons/check';
import EyeOff from '@components/icons/eye-off';
import Folder from '@components/icons/folder';
import Gear from '@components/icons/gear';
import Log from '@components/icons/log';
import Pull from '@components/icons/pull';
import Push from '@components/icons/push';
import Question from '@components/icons/question';
import Search from '@components/icons/search';
import Waves from '@components/icons/waves';

const ICONS = {
  Check, EyeOff, Folder, Gear, Log, Pull, Push, Question, Search, Waves,
};

describe('icons', () => {
  Object.entries(ICONS).forEach(([name, Icon]) => {
    it(`the ${name} icon is a picture with the given class, hidden from assistive technology`, () => {
      const { container } = render(<Icon className="panel__icon" />);
      const svg = container.querySelector('svg');
      expect(svg).toHaveClass('panel__icon');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg?.querySelector('path, circle')).not.toBeNull();
    });

    it(`the ${name} icon is drawn with round strokes 1.8 wide`, () => {
      const { container } = render(<Icon className="panel__icon" />);
      const svg = container.querySelector('svg');
      expect(svg).toHaveAttribute('stroke-width', '1.8');
      expect(svg).toHaveAttribute('stroke-linecap', 'round');
      expect(svg).toHaveAttribute('stroke-linejoin', 'round');
    });
  });
});
