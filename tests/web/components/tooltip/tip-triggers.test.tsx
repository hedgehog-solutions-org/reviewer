import {
  act, fireEvent, render, screen,
} from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Dialog from '@components/dialog';
import { tip } from '@components/tooltip/tip';
import { SHOW_TIP_MS, TOOLTIP_ID } from '@components/tooltip/tip-triggers';
import {
  TipBar as Bar, TipPage as Page, button, byKeys, drawnUnlessHidden, hover, pass, shown, tooltip,
} from '../../support/tip-layer';

const flushWatch = () => act(async () => {});

describe('what shows a tip and what takes it away', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    drawnUnlessHidden();
  });

  afterEach(() => vi.useRealTimers());

  describe('a trigger that is hidden', () => {
    const Offline = ({ hidden, barHidden = false }: { hidden: boolean; barHidden?: boolean }) => (
      <Page>
        <div className="bar" hidden={barHidden}>
          <span className="offline" hidden={hidden} {...tip('No network connection')}>Offline</span>
        </div>
      </Page>
    );

    const offline = () => document.querySelector('.offline')!;

    it('hidden during the delay, shows no tip at all', () => {
      const { rerender } = render(<Offline hidden={false} />);
      hover(offline());
      pass(SHOW_TIP_MS - 1);
      rerender(<Offline hidden />);
      pass(1);
      expect(tooltip()).toBeNull();
    });

    it('hidden while its tip shows, with the same words, takes the tip away', async () => {
      const { rerender } = render(<Offline hidden={false} />);
      shown(offline());
      expect(tooltip()).toHaveTextContent('No network connection');
      rerender(<Offline hidden />);
      await flushWatch();
      expect(tooltip()).toBeNull();
    });

    it('inside something hidden while its tip shows, takes the tip away', async () => {
      const { rerender } = render(<Offline hidden={false} />);
      shown(offline());
      rerender(<Offline hidden={false} barHidden />);
      await flushWatch();
      expect(tooltip()).toBeNull();
    });
  });

  describe('keys', () => {
    it('a key typed takes a hover tip away, and it does not come back while the pointer stays', () => {
      render(<Bar />);
      shown(button('Pull'));
      fireEvent.keyDown(document.body, { key: 'a' });
      expect(tooltip()).toBeNull();
      fireEvent.pointerOver(button('Pull'));
      pass(SHOW_TIP_MS);
      expect(tooltip()).toBeNull();
    });

    it.each([['Shift'], ['Meta'], ['Tab']])('%s alone leaves the tip', (key) => {
      render(<Bar />);
      shown(button('Pull'));
      fireEvent.keyDown(document.body, { key });
      expect(tooltip()).toHaveTextContent('Take in what changed');
    });

    it('keys of a composition are not heard: its Escape is the composition\'s own', () => {
      render(<Bar />);
      shown(button('Pull'));
      const escape = new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true });
      document.body.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(false);
      expect(tooltip()).toHaveTextContent('Take in what changed');
      fireEvent.keyDown(document.body, { key: 'Escape', keyCode: 229 });
      expect(tooltip()).toHaveTextContent('Take in what changed');
    });

    it('Escape while a field elsewhere is typed in takes the tip away and reaches the field', () => {
      const heard = vi.fn();

      render(
        <Page>
          <input aria-label="Name" onKeyDown={(event) => heard(event.defaultPrevented)} />
          <button type="button" {...tip('Send your changes')}>Push</button>
        </Page>,
      );

      act(() => screen.getByRole('textbox').focus());
      shown(button('Push'));
      fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
      expect(tooltip()).toBeNull();
      expect(heard).toHaveBeenCalledWith(false);
    });

    it('Escape in a dialog\'s field closes the dialog, its tip gone with it', () => {
      const onCancel = vi.fn();

      render(
        <Page>
          <Dialog title="Details" onCancel={onCancel}>
            <input aria-label="Title" />
            <button type="button" {...tip('Open the details')}>Details</button>
          </Dialog>
        </Page>,
      );

      act(() => screen.getByRole('textbox').focus());
      shown(button('Details'));
      fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
      expect(tooltip()).toBeNull();
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it('Escape on the button whose tip shows takes only the tip: the dialog stays open', () => {
      const onCancel = vi.fn();

      render(
        <Page>
          <Dialog title="Push" onCancel={onCancel}>
            <button type="button" {...tip('Send your changes')}>Push</button>
          </Dialog>
        </Page>,
      );

      byKeys(button('Push'));
      fireEvent.keyDown(button('Push'), { key: 'Escape' });
      expect(tooltip()).toBeNull();
      expect(onCancel).not.toHaveBeenCalled();
    });
  });

  describe('a dialog', () => {
    const Opener = () => {
      const [open, setOpen] = useState(false);

      return (
        <Page>
          <button type="button" {...tip('Theme and language')} onKeyUp={() => setOpen(true)}>
            Settings
          </button>
          {open && (
            <Dialog title="Settings" onCancel={() => setOpen(false)}>
              <button type="button" {...tip('Close the settings')}>Done</button>
            </Dialog>
          )}
        </Page>
      );
    };

    it('opened after a tip showed takes the tip away, and Escape is then the dialog\'s', () => {
      render(<Opener />);
      shown(button('Settings'));
      fireEvent.keyUp(button('Settings'));
      expect(tooltip()).toBeNull();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('keeps the tip of the button inside it that the keys brought the focus to', () => {
      const Focused = ({ open }: { open: boolean }) => (
        <Page>
          {open && (
            <Dialog title="Settings" onCancel={vi.fn()}>
              <button
                type="button"
                {...tip('Close the settings')}
                ref={(element) => element?.focus()}
              >
                Done
              </button>
            </Dialog>
          )}
        </Page>
      );

      const { rerender } = render(<Focused open={false} />);
      fireEvent.keyDown(document.body, { key: 'Tab' });
      rerender(<Focused open />);
      expect(tooltip()).toHaveTextContent('Close the settings');
    });
  });

  it('a tip the keys brought stays while the pointer passes elsewhere, and goes with the focus', () => {
    render(<Bar />);
    byKeys(button('Push'));
    hover(document.body);
    pass(SHOW_TIP_MS);
    expect(tooltip()).toHaveTextContent('Send your changes');
    act(() => button('Push').blur());
    expect(tooltip()).toBeNull();
  });

  describe('a scroll', () => {
    const rectsOf = (top: () => number) => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function rect(this: HTMLElement) {
        return this.id === TOOLTIP_ID
          ? new DOMRect(0, 0, 120, 24)
          : new DOMRect(200, top(), 40, 20);
      });

    const Scrolled = () => (
      <Page>
        <main>
          <button type="button" {...tip('Send your changes')}>Push</button>
        </main>
      </Page>
    );

    beforeEach(() => {
      vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
      vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800);
    });

    it('that brings the focused button into sight moves its tip with it', () => {
      let top = 900;
      rectsOf(() => top);
      render(<Scrolled />);
      byKeys(button('Push'));
      top = 300;
      fireEvent.scroll(document.querySelector('main')!);
      expect(tooltip()).toHaveTextContent('Send your changes');
      expect(tooltip()).toHaveStyle({ top: '326px' });
    });

    it('takes a hover tip away', () => {
      rectsOf(() => 300);
      render(<Scrolled />);
      shown(button('Push'));
      fireEvent.scroll(document.querySelector('main')!);
      expect(tooltip()).toBeNull();
    });
  });

  it('describes the focus inside a trigger, a tick inside its label, not the label', () => {
    render(
      <Page>
        <label className="done" htmlFor="tick" {...tip('This record is checked against the scan')}>
          <input id="tick" type="checkbox" />
          Done
        </label>
      </Page>,
    );

    const tick = screen.getByRole('checkbox', { name: 'Done' });
    byKeys(tick);
    expect(tick).toHaveAccessibleDescription('This record is checked against the scan');
    expect(document.querySelector('.done')).not.toHaveAttribute('aria-describedby');
  });
});
