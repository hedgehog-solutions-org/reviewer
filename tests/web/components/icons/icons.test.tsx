import { render } from '@testing-library/preact';
import type { ComponentType } from 'preact';
import { describe, expect, it } from 'vitest';
import Bell from '@components/icons/bell';
import Chat from '@components/icons/chat';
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
import { getElement } from '../../support/elements';

const ICONS: readonly (readonly [string, ComponentType<{ className?: string }>])[] = [
  ['Bell', Bell], ['Chat', Chat], ['Check', Check], ['EyeOff', EyeOff], ['Folder', Folder], ['Gear', Gear],
  ['Log', Log], ['Pull', Pull], ['Push', Push], ['Question', Question], ['Search', Search],
  ['Waves', Waves],
];

describe('icons', () => {
  ICONS.forEach(([name, Icon]) => {
    it(`the ${name} icon is a picture with the given class, hidden from assistive technology`, () => {
      render(<Icon className="panel__icon" />);
      const svg = getElement('.panel__icon');
      expect(svg.tagName).toBe('svg');
      expect(svg).toHaveAttribute('aria-hidden', 'true');
      expect(svg.querySelector('path, circle')).not.toBeNull();
    });

    it(`the ${name} icon is drawn with round strokes 1.8 wide`, () => {
      render(<Icon className="panel__icon" />);
      const svg = getElement('.panel__icon');
      expect(svg).toHaveAttribute('stroke-width', '1.8');
      expect(svg).toHaveAttribute('stroke-linecap', 'round');
      expect(svg).toHaveAttribute('stroke-linejoin', 'round');
    });
  });
});
