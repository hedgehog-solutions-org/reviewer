import { render, screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { labelTip, tip } from '@components/tooltip/tip';

describe('tip', () => {
  it('gives an element its words as a tip, and no title for the browser to show', () => {
    render(<button type="button" {...tip('Back to the list of folders')}>← Folders</button>);
    const back = screen.getByRole('button', { name: '← Folders' });
    expect(back).toHaveAttribute('data-tip', 'Back to the list of folders');
    expect(back).not.toHaveAttribute('title');
    expect(back).not.toHaveAttribute('aria-label');
  });

  it.each([[''], [null], [undefined]])('gives no tip for no words (%j)', (text) => {
    expect(tip(text)).toEqual({});
  });
});

describe('labelTip', () => {
  it('names a control that has no words of its own by its tip', () => {
    render(<button type="button" {...labelTip('Book details')}><svg aria-hidden="true" /></button>);
    const details = screen.getByRole('button', { name: 'Book details' });
    expect(details).toHaveAttribute('data-tip', 'Book details');
    expect(details).not.toHaveAttribute('title');
  });

  it.each([[''], [null], [undefined]])('gives neither a tip nor a name for no words (%j)', (text) => {
    expect(labelTip(text)).toEqual({});
  });
});
