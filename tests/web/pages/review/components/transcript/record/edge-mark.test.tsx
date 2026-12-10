import { render, screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { LocalEdgeKind } from '@pages/review/models/local-edges';
import EdgeMark from '@pages/review/components/transcript/record/edge-mark';
import { tipOf } from '../../../../../support/tips';

describe('the coloured edge of an item changed here', () => {
  it('is drawn in its kind\'s colour, and said and shown on hover as what it means', () => {
    render(<EdgeMark block="record" edge={{ kind: LocalEdgeKind.New, title: 'New here, not sent yet' }} />);
    const edge = screen.getByRole('img', { name: 'New here, not sent yet' });
    expect(edge).toHaveClass('record__edge', 'record__edge--new');
    expect(tipOf(edge)).toBe('New here, not sent yet');
  });

  it('is hidden when there is none', () => {
    const { container } = render(<EdgeMark block="part" edge={null} />);
    const edge = container.querySelector('.part__edge')!;
    expect(edge).not.toBeVisible();
    expect(edge).not.toHaveAttribute('aria-label');
  });
});
