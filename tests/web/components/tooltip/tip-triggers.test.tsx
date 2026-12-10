import {
  act, fireEvent, render,
} from '@testing-library/preact';
import { useState } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Dialog from '@components/dialog';
import { tip } from '@components/tooltip/tip';
import { SHOW_TIP_MS, TOOLTIP_ID } from '@components/tooltip/tip-triggers';
import {
  PULL_TIP, PUSH_TIP, TipBar as Bar, TipPage as Page, button, byKeys, drawnUnlessHidden, hover,
  pass, shown, tooltip,
} from '../../support/tip-layer';
import { getElement, queryElement } from '../../support/elements';

const OFFLINE_TIP = 'No network connection';
const DETAILS_TIP = 'Open the details';
const SETTINGS_TIP = 'Theme and language';
const CLOSE_SETTINGS_TIP = 'Close the settings';
const CHECKED_TIP = 'This record is checked against the scan';

const flushWatch = () => act(async () => {});

describe('TipTriggers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    drawnUnlessHidden();
  });

  afterEach(() => vi.useRealTimers());

  describe('a trigger that is hidden', () => {
    const Offline = ({ hidden, barHidden = false }: { hidden: boolean; barHidden?: boolean }) => (
      <Page>
        <div className="bar" hidden={barHidden}>
          <span className="probe__offline" hidden={hidden} {...tip(OFFLINE_TIP)}>Offline</span>
        </div>
      </Page>
    );

    const offline = () => getElement('.probe__offline');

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
      expect(tooltip()).toHaveTextContent(OFFLINE_TIP);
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
      shown(button('pull'));
      fireEvent.keyDown(document.body, { key: 'a' });
      expect(tooltip()).toBeNull();
      fireEvent.pointerOver(button('pull'));
      pass(SHOW_TIP_MS);
      expect(tooltip()).toBeNull();
    });

    it.each([['Shift'], ['Meta'], ['Tab']])('%s alone leaves the tip', (key) => {
      render(<Bar />);
      shown(button('pull'));
      fireEvent.keyDown(document.body, { key });
      expect(tooltip()).toHaveTextContent(PULL_TIP);
    });

    it('keys of a composition are not heard: its Escape is the composition\'s own', () => {
      render(<Bar />);
      shown(button('pull'));
      const escape = new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true });
      document.body.dispatchEvent(escape);
      expect(escape.defaultPrevented).toBe(false);
      expect(tooltip()).toHaveTextContent(PULL_TIP);
      fireEvent.keyDown(document.body, { key: 'Escape', keyCode: 229 });
      expect(tooltip()).toHaveTextContent(PULL_TIP);
    });

    it('Escape while a field elsewhere is typed in takes the tip away and reaches the field', () => {
      const heard = vi.fn();

      render(
        <Page>
          <input className="probe__name" onKeyDown={(event) => heard(event.defaultPrevented)} />
          <button type="button" className="tip-bar__push" {...tip(PUSH_TIP)}>Push</button>
        </Page>,
      );

      act(() => getElement('.probe__name').focus());
      shown(button('push'));
      fireEvent.keyDown(getElement('.probe__name'), { key: 'Escape' });
      expect(tooltip()).toBeNull();
      expect(heard).toHaveBeenCalledWith(false);
    });

    it('Escape in a dialog\'s field closes the dialog, its tip gone with it', () => {
      const onCancel = vi.fn();

      render(
        <Page>
          <Dialog title="Details" onCancel={onCancel}>
            <input className="probe__title" />
            <button type="button" className="tip-bar__open-details" {...tip(DETAILS_TIP)}>Details</button>
          </Dialog>
        </Page>,
      );

      act(() => getElement('.probe__title').focus());
      shown(button('open-details'));
      fireEvent.keyDown(getElement('.probe__title'), { key: 'Escape' });
      expect(tooltip()).toBeNull();
      expect(onCancel).toHaveBeenCalledOnce();
    });

    it('Escape on the button whose tip shows takes only the tip: the dialog stays open', () => {
      const onCancel = vi.fn();

      render(
        <Page>
          <Dialog title="Push" onCancel={onCancel}>
            <button type="button" className="tip-bar__push" {...tip(PUSH_TIP)}>Push</button>
          </Dialog>
        </Page>,
      );

      byKeys(button('push'));
      fireEvent.keyDown(button('push'), { key: 'Escape' });
      expect(tooltip()).toBeNull();
      expect(onCancel).not.toHaveBeenCalled();
    });
  });

  describe('a dialog', () => {
    const Opener = () => {
      const [open, setOpen] = useState(false);

      return (
        <Page>
          <button
            type="button"
            className="tip-bar__settings"
            {...tip(SETTINGS_TIP)}
            onKeyUp={() => setOpen(true)}
          >
            Settings
          </button>
          {open && (
            <Dialog title="Settings" onCancel={() => setOpen(false)}>
              <button type="button" {...tip(CLOSE_SETTINGS_TIP)}>Done</button>
            </Dialog>
          )}
        </Page>
      );
    };

    it('opened after a tip showed takes the tip away, and Escape is then the dialog\'s', () => {
      render(<Opener />);
      shown(button('settings'));
      fireEvent.keyUp(button('settings'));
      expect(queryElement('.dialog')).not.toBeNull();
      expect(tooltip()).toBeNull();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(queryElement('.dialog')).toBeNull();
    });

    it('keeps the tip of the button inside it that the keys brought the focus to', () => {
      const Focused = ({ open }: { open: boolean }) => (
        <Page>
          {open && (
            <Dialog title="Settings" onCancel={vi.fn()}>
              <button
                type="button"
                {...tip(CLOSE_SETTINGS_TIP)}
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
      expect(tooltip()).toHaveTextContent(CLOSE_SETTINGS_TIP);
    });
  });

  it('a tip the keys brought stays while the pointer passes elsewhere, and goes with the focus', () => {
    render(<Bar />);
    byKeys(button('push'));
    hover(document.body);
    pass(SHOW_TIP_MS);
    expect(tooltip()).toHaveTextContent(PUSH_TIP);
    act(() => button('push').blur());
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
          <button type="button" className="tip-bar__push" {...tip(PUSH_TIP)}>Push</button>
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
      byKeys(button('push'));
      top = 300;
      fireEvent.scroll(document.querySelector('main')!);
      expect(tooltip()).toHaveTextContent(PUSH_TIP);
      expect(tooltip()).toHaveStyle({ top: '326px' });
    });

    it('takes a hover tip away', () => {
      rectsOf(() => 300);
      render(<Scrolled />);
      shown(button('push'));
      fireEvent.scroll(document.querySelector('main')!);
      expect(tooltip()).toBeNull();
    });
  });

  it('describes the focus inside a trigger, a tick inside its label, not the label', () => {
    render(
      <Page>
        <label className="probe__done" htmlFor="tick" {...tip(CHECKED_TIP)}>
          <input id="tick" className="probe__tick" type="checkbox" />
          Done
        </label>
      </Page>,
    );

    const tick = getElement('.probe__tick');
    byKeys(tick);
    expect(tick).toHaveAccessibleDescription(CHECKED_TIP);
    expect(getElement('.probe__done')).not.toHaveAttribute('aria-describedby');
  });
});
