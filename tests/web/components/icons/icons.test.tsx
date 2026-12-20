import { render } from '@testing-library/preact';
import type { ComponentType } from 'preact';
import { describe, expect, it } from 'vitest';
import BellIcon from '@components/icons/bell';
import ChatIcon from '@components/icons/chat';
import CheckIcon from '@components/icons/check';
import ChevronRightIcon from '@components/icons/chevron-right';
import ChevronUpIcon from '@components/icons/chevron-up';
import EyeOffIcon from '@components/icons/eye-off';
import FolderIcon from '@components/icons/folder';
import GearIcon from '@components/icons/gear';
import LinkedIcon from '@components/icons/linked';
import LogIcon from '@components/icons/log';
import PullIcon from '@components/icons/pull';
import PushIcon from '@components/icons/push';
import QuestionIcon from '@components/icons/question';
import SearchIcon from '@components/icons/search';
import WarningIcon from '@components/icons/warning';
import WavesIcon from '@components/icons/waves';
import { getElement } from '../../support/elements';

const ICONS: readonly (readonly [string, ComponentType<{ className?: string }>])[] = [
  ['BellIcon', BellIcon], ['ChatIcon', ChatIcon], ['CheckIcon', CheckIcon], ['ChevronRightIcon', ChevronRightIcon],
  ['ChevronUpIcon', ChevronUpIcon], ['EyeOffIcon', EyeOffIcon], ['FolderIcon', FolderIcon], ['GearIcon', GearIcon],
  ['LinkedIcon', LinkedIcon], ['LogIcon', LogIcon], ['PullIcon', PullIcon], ['PushIcon', PushIcon], ['QuestionIcon', QuestionIcon],
  ['SearchIcon', SearchIcon], ['WarningIcon', WarningIcon], ['WavesIcon', WavesIcon],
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
