import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { LocalEdgeKind } from '@pages/review/models/local-edges';
import EdgeMark from '@pages/review/components/transcript/record/edge-mark';
import { getElement } from '../../../../../support/elements';
import tipOf from '../../../../../support/tips';

const TITLE = 'New here, not sent yet';

describe('<EdgeMark>', () => {
  it('is drawn in its kind\'s colour, and said and shown on hover as what it means', () => {
    render(<EdgeMark block="record" edge={{ kind: LocalEdgeKind.New, title: TITLE }} />);
    const edge = getElement('.record__edge');
    expect(edge).toHaveClass('record__edge', 'record__edge--new');
    expect(edge).toHaveAttribute('aria-label', TITLE);
    expect(tipOf(edge)).toBe(TITLE);
  });

  it('is hidden when there is none', () => {
    render(<EdgeMark block="part" edge={null} />);
    const edge = getElement('.part__edge');
    expect(edge).not.toBeVisible();
    expect(edge).not.toHaveAttribute('aria-label');
  });
});
