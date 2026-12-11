import { fireEvent } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import { ChangeMark } from '@models/commit/change-tones';
import MarkChip from '@pages/review/components/transcript/record/mark-chip';
import { reviewingAppState } from '../../../../../support/app-state';
import { getElement } from '../../../../../support/elements';
import renderApp from '../../../../../support/render-app';
import tipOf from '../../../../../support/tips';
import { t } from '../../../../../support/words';

const LABEL = 'Rejected';
const TITLE = 'The moderator said no';
const REJECTED = { kind: ChangeMark.Rejected, label: LABEL, title: TITLE };

describe('<MarkChip>', () => {
  it('shows its mark in its tone, said as the mark and what it means', () => {
    renderApp(<MarkChip block="record" mark={REJECTED} onPress={vi.fn()} />, { state: reviewingAppState() });
    const chip = getElement('.record__sync');
    expect(chip.textContent).toBe(LABEL);
    expect(chip).toHaveAttribute('aria-label', t('markSpoken', { mark: LABEL, detail: TITLE }));
    expect(tipOf(chip)).toBe(TITLE);
    expect(chip).toHaveClass('record__sync', 'record__sync--error');
  });

  it('is hidden when there is nothing to say', () => {
    renderApp(<MarkChip block="part" mark={null} onPress={vi.fn()} />, { state: reviewingAppState() });
    const chip = getElement('.part__sync');
    expect(chip).not.toBeVisible();
    expect(chip).not.toHaveAttribute('aria-label');
  });

  it('pressing the chip asks for what it stands for', () => {
    const press = vi.fn();
    renderApp(<MarkChip block="record" mark={REJECTED} onPress={press} />, { state: reviewingAppState() });
    fireEvent.click(getElement('.record__sync'));
    expect(press).toHaveBeenCalledTimes(1);
  });
});
