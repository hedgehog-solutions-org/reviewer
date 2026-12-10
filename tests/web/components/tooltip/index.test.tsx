import {
  act, fireEvent, render, screen,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Dialog from '@components/dialog';
import { tip } from '@components/tooltip/tip';
import {
  LEAVE_TIP_MS, SHOW_TIP_MS, TOOLTIP_ID, WARM_TIP_MS,
} from '@components/tooltip/tip-triggers';
import runningAnimations, { type RunningAnimations } from '../../support/running-animations';
import {
  TipBar as Bar, TipPage as Page, button, byKeys, drawnUnlessHidden, hover, pass, pointTo, shown,
  tooltip,
} from '../../support/tip-layer';

describe('Tooltip', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    drawnUnlessHidden();
  });

  afterEach(() => vi.useRealTimers());

  describe('on hover', () => {
    it('shows the tip of what the pointer rests on, after the delay and not a moment sooner', () => {
      render(<Bar />);
      hover(button('Pull'));
      pass(SHOW_TIP_MS - 1);
      expect(tooltip()).toBeNull();
      pass(1);
      expect(tooltip()).toHaveTextContent('Take in what changed');
      expect(tooltip()).toHaveAttribute('id', TOOLTIP_ID);
    });

    it('waits about half a second, long enough not to show a tip on the way across', () => {
      expect(SHOW_TIP_MS).toBeGreaterThanOrEqual(400);
      expect(SHOW_TIP_MS).toBeLessThanOrEqual(700);
    });

    it('shows nothing when the pointer moves on before the delay', () => {
      render(<Bar />);
      hover(button('Pull'));
      pass(SHOW_TIP_MS - 1);
      pointTo(button('Pull'), document.body);
      pass(SHOW_TIP_MS);
      expect(tooltip()).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('goes when the pointer leaves, and is gone once it has faded out', () => {
      render(<Bar />);
      shown(button('Pull'));
      pointTo(button('Pull'), document.body);
      pass(LEAVE_TIP_MS - 1);
      expect(tooltip()).toHaveTextContent('Take in what changed');
      pass(1);
      expect(tooltip()).toBeNull();
    });

    it('the next tip along a toolbar shows at once, and so does one a moment after the last went', () => {
      render(<Bar />);
      shown(button('Pull'));
      pointTo(button('Pull'), button('Push'));
      expect(tooltip()).toHaveTextContent('Send your changes');
      pointTo(button('Push'), document.body);
      pass(LEAVE_TIP_MS);
      expect(tooltip()).toBeNull();
      pass(WARM_TIP_MS - 1);
      hover(button('Close'));
      expect(tooltip()).toHaveTextContent('Close');
    });

    it('a tip a while after the last one went waits the delay again', () => {
      render(<Bar />);
      shown(button('Pull'));
      pointTo(button('Pull'), document.body);
      pass(LEAVE_TIP_MS + WARM_TIP_MS);
      hover(button('Push'));
      expect(tooltip()).toBeNull();
      pass(SHOW_TIP_MS);
      expect(tooltip()).toHaveTextContent('Send your changes');
    });

    it('stays while the pointer is on the tip itself, and goes when it leaves both', () => {
      render(<Bar />);
      shown(button('Pull'));
      const shownTip = tooltip()!;
      pointTo(button('Pull'), shownTip);
      pass(LEAVE_TIP_MS * 3);
      expect(tooltip()).toBe(shownTip);
      pointTo(shownTip, document.body);
      pass(LEAVE_TIP_MS);
      expect(tooltip()).toBeNull();
    });

    it('a disabled button that has no pointer events of its own still shows its tip', () => {
      render(
        <Page>
          <div className="bar">
            <button type="button" disabled {...tip('Nothing to send')}>Push</button>
          </div>
        </Page>,
      );

      const bar = document.querySelector('.bar')!;
      fireEvent.pointerOut(bar, { relatedTarget: button('Push') });
      pass(SHOW_TIP_MS);
      expect(tooltip()).toHaveTextContent('Nothing to send');
    });
  });

  describe('on focus', () => {
    it('shows at once when the keys moved the focus', () => {
      render(<Bar />);
      byKeys(button('Push'));
      expect(tooltip()).toHaveTextContent('Send your changes');
    });

    it('shows at once when Option+Tab, Safari\'s way to reach a button, moved the focus', () => {
      render(<Bar />);
      fireEvent.keyDown(document.body, { key: 'Tab', altKey: true });
      act(() => button('Push').focus());
      expect(tooltip()).toHaveTextContent('Send your changes');
    });

    it('shows nothing when a shortcut moved the focus', () => {
      render(<Bar />);
      fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
      act(() => button('Push').focus());
      expect(tooltip()).toBeNull();
    });

    it('shows nothing when a click moved the focus', () => {
      render(<Bar />);
      fireEvent.pointerDown(button('Push'));
      act(() => button('Push').focus());
      pass(SHOW_TIP_MS);
      expect(tooltip()).toBeNull();
    });

    it('goes when the focus leaves', () => {
      render(<Bar />);
      byKeys(button('Push'));
      act(() => button('Push').blur());
      expect(tooltip()).toBeNull();
    });

    it('goes when the button is pressed with a key', () => {
      render(<Bar />);
      byKeys(button('Push'));
      fireEvent.click(button('Push'));
      expect(tooltip()).toBeNull();
    });
  });

  describe('it goes', () => {
    it('when the button is pressed, and comes back only once the pointer has left and returned', () => {
      render(<Bar />);
      shown(button('Pull'));
      fireEvent.pointerDown(button('Pull'));
      expect(tooltip()).toBeNull();
      fireEvent.pointerOver(button('Pull'));
      pass(SHOW_TIP_MS);
      expect(tooltip()).toBeNull();
      pointTo(button('Pull'), document.body);
      pass(LEAVE_TIP_MS + WARM_TIP_MS);
      shown(button('Pull'));
      expect(tooltip()).toHaveTextContent('Take in what changed');
    });

    it.each([
      ['the page scrolls', () => fireEvent.scroll(document.querySelector('main')!)],
      ['the wheel turns', () => fireEvent.wheel(button('Pull'))],
      ['the window loses the focus', () => fireEvent.blur(window)],
    ])('when %s', (_, away) => {
      render(<Page><main><button type="button" {...tip('Take in what changed')}>Pull</button></main></Page>);
      shown(button('Pull'));
      away();
      expect(tooltip()).toBeNull();
    });

    it('when its button leaves the page', async () => {
      const { rerender } = render(<Bar />);
      shown(button('Pull'));
      rerender(<Page><p>Gone</p></Page>);
      await act(async () => {});
      expect(tooltip()).toBeNull();
    });
  });

  describe('its fade', () => {
    let animations: RunningAnimations;

    beforeEach(() => {
      animations = runningAnimations((element) => element.id === TOOLTIP_ID);
    });

    afterEach(() => animations.remove());

    const fadingOut = () => {
      render(<Bar />);
      shown(button('Pull'));
      pointTo(button('Pull'), document.body);
      pass(LEAVE_TIP_MS);
    };

    it('is placed first, then shown, so it eases in from where it starts', () => {
      render(<Bar />);
      shown(button('Pull'));
      expect(tooltip()).toHaveClass('tooltip', 'tooltip--below', 'tooltip--on');
    });

    it('going, it stays, marked as leaving, until its fade has ended', async () => {
      fadingOut();
      expect(tooltip()).toHaveClass('tooltip--leaving');
      expect(tooltip()).not.toHaveClass('tooltip--on');
      await animations.end();
      expect(tooltip()).toBeNull();
    });

    it('turned back as it fades out, the same tip is shown again, from where its fade was', async () => {
      fadingOut();
      const fading = tooltip();
      hover(button('Pull'));
      expect(tooltip()).toBe(fading);
      expect(tooltip()).toHaveClass('tooltip--on');
      expect(tooltip()).not.toHaveClass('tooltip--leaving');
      await animations.end();
      expect(tooltip()).toHaveTextContent('Take in what changed');
    });

    it('sent away as it fades in, the same tip fades out from where its fade was', () => {
      render(<Bar />);
      byKeys(button('Push'));
      const fadingIn = tooltip();
      act(() => button('Push').blur());
      expect(tooltip()).toBe(fadingIn);
      expect(tooltip()).toHaveClass('tooltip--leaving');
    });

    it('a tip gone before it was drawn is never drawn, and has no fade to play', () => {
      render(<Bar />);
      fireEvent.keyDown(document.body, { key: 'Tab' });

      act(() => {
        button('Push').focus();
        button('Push').blur();
      });

      expect(tooltip()).toBeNull();
    });
  });

  describe('Escape', () => {
    it('over a tip takes the tip away and leaves the dialog open; the next one closes the dialog', () => {
      const onCancel = vi.fn();

      render(
        <Page>
          <Dialog title="Push" onCancel={onCancel}>
            <button type="button" {...tip('Send your changes')}>Push</button>
          </Dialog>
        </Page>,
      );

      shown(button('Push'));
      fireEvent.keyDown(button('Push'), { key: 'Escape' });
      expect(tooltip()).toBeNull();
      expect(onCancel).not.toHaveBeenCalled();
      fireEvent.keyDown(button('Push'), { key: 'Escape' });
      expect(onCancel).toHaveBeenCalledOnce();
    });
  });

  it('shows the new words when its button\'s tip changes while it is shown', async () => {
    const { rerender } = render(<Page><button type="button" {...tip('someone@example.org')}>so…</button></Page>);
    shown(button('so…'));
    rerender(<Page><button type="button" {...tip('Copied')}>so…</button></Page>);
    await act(async () => {});
    expect(tooltip()).toHaveTextContent('Copied');
  });

  it('keeps the line breaks of its words', () => {
    render(<Page><span {...tip('one\ntwo')}>one</span></Page>);
    shown(screen.getByText('one'));
    expect(tooltip()?.textContent).toBe('one\ntwo');
  });

  describe('what it says to assistive technology', () => {
    it('describes a button that has words of its own while it shows, and no longer once gone', () => {
      render(<Bar />);
      shown(button('Pull'));
      expect(button('Pull')).toHaveAccessibleDescription('Take in what changed');
      pointTo(button('Pull'), document.body);
      pass(LEAVE_TIP_MS);
      expect(button('Pull')).not.toHaveAttribute('aria-describedby');
    });

    it('does not describe a button named by the same words', () => {
      render(<Bar />);
      shown(button('Close'));
      expect(button('Close')).not.toHaveAttribute('aria-describedby');
    });

    it('keeps what already described the element, and gives it back after', () => {
      render(
        <Page>
          <button type="button" aria-describedby="why" {...tip('Send your changes')}>Push</button>
          <p id="why">Nothing to send</p>
        </Page>,
      );

      shown(button('Push'));
      expect(button('Push')).toHaveAttribute('aria-describedby', `why ${TOOLTIP_ID}`);
      fireEvent.pointerDown(button('Push'));
      expect(button('Push')).toHaveAttribute('aria-describedby', 'why');
    });

    it('is a tooltip, drawn in the body as the dialogs are', () => {
      const { container } = render(<Bar />);
      shown(button('Pull'));
      expect(tooltip()?.parentElement).toBe(document.body);
      expect(container.contains(tooltip())).toBe(false);
    });
  });

  it('is placed below its button, centred, by the button\'s place on the screen', () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800);

    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect(this: HTMLElement) {
      return this.id === TOOLTIP_ID
        ? new DOMRect(0, 0, 120, 24)
        : new DOMRect(200, 40, 40, 20);
    });

    render(<Bar />);
    shown(button('Pull'));
    expect(tooltip()).toHaveClass('tooltip', 'tooltip--below');
    expect(tooltip()).toHaveStyle({ left: '160px', top: '66px' });
  });

  it('leaves no listener and no timer behind once gone', () => {
    const { unmount } = render(<Bar />);
    hover(button('Pull'));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    const pull = document.createElement('button');
    pull.setAttribute('data-tip', 'Take in what changed');
    document.body.append(pull);
    hover(pull);
    pass(SHOW_TIP_MS);
    expect(tooltip()).toBeNull();
    pull.remove();
  });
});
