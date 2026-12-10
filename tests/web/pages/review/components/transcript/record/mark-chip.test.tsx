import { fireEvent, screen as shown } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import { ChangeMark } from '@models/commit/change-tones';
import MarkChip from '@pages/review/components/transcript/record/mark-chip';
import { reviewingAppState } from '../../../../../support/app-state';
import renderApp from '../../../../../support/render-app';
import tipOf from '../../../../../support/tips';

const REJECTED = { kind: ChangeMark.Rejected, label: 'Rejected', title: 'The moderator said no' };

describe('the chip of how an item stands against its repository', () => {
  it('shows its mark in its tone, said as the mark and what it means', () => {
    renderApp(<MarkChip block="record" mark={REJECTED} onPress={vi.fn()} />, { state: reviewingAppState() });
    const chip = shown.getByRole('button', { name: 'Rejected: The moderator said no' });
    expect(chip).toHaveTextContent('Rejected');
    expect(tipOf(chip)).toBe('The moderator said no');
    expect(chip).toHaveClass('record__sync', 'record__sync--error');
  });

  it('is hidden when there is nothing to say', () => {
    const { container } = renderApp(<MarkChip block="part" mark={null} onPress={vi.fn()} />, { state: reviewingAppState() });
    const chip = container.querySelector('.part__sync')!;
    expect(chip).not.toBeVisible();
    expect(chip).not.toHaveAttribute('aria-label');
  });

  it('pressing the chip asks for what it stands for', () => {
    const press = vi.fn();
    renderApp(<MarkChip block="record" mark={REJECTED} onPress={press} />, { state: reviewingAppState() });
    fireEvent.click(shown.getByRole('button', { name: 'Rejected: The moderator said no' }));
    expect(press).toHaveBeenCalledTimes(1);
  });
});
