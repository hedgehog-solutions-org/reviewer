import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { labelTip, tip } from '@components/tooltip/tip';
import { getElement } from '../../support/elements';

const BACK_TIP = 'Back to the list of folders';
const DETAILS_NAME = 'Book details';

describe('tip()', () => {
  it('gives an element its words as a tip, and no title for the browser to show', () => {
    render(<button type="button" className="probe__back" {...tip(BACK_TIP)}>← Folders</button>);
    const back = getElement('.probe__back');
    expect(back).toHaveAttribute('data-tip', BACK_TIP);
    expect(back).not.toHaveAttribute('title');
    expect(back).not.toHaveAttribute('aria-label');
  });

  it.each([[''], [null], [undefined]])('gives no tip for no words (%j)', (text) => {
    expect(tip(text)).toEqual({});
  });

  describe('labelTip()', () => {
    it('names a control that has no words of its own by its tip', () => {
      render(
        <button type="button" className="probe__details" {...labelTip(DETAILS_NAME)}>
          <svg aria-hidden="true" />
        </button>,
      );

      const details = getElement('.probe__details');
      expect(details).toHaveAttribute('data-tip', DETAILS_NAME);
      expect(details).toHaveAccessibleName(DETAILS_NAME);
      expect(details).not.toHaveAttribute('title');
    });

    it.each([[''], [null], [undefined]])('gives neither a tip nor a name for no words (%j)', (text) => {
      expect(labelTip(text)).toEqual({});
    });
  });
});
