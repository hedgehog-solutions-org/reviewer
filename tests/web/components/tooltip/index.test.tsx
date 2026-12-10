import {
  act, fireEvent, render,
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
  CLOSE_TIP, PULL_TIP, PUSH_TIP, TipBar as Bar, TipPage as Page, button, byKeys, drawnUnlessHidden,
  hover, pass, pointTo, shown, tooltip,
} from '../../support/tip-layer';
import { getElement } from '../../support/elements';

const NOTHING_TO_SEND = 'Nothing to send';
const ADDRESS = 'someone@example.org';
const COPIED = 'Copied';
const TWO_LINES = 'one\ntwo';

describe('<Tooltip>', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    drawnUnlessHidden();
  });

  afterEach(() => vi.useRealTimers());

  describe('on hover', () => {
    it('shows the tip of what the pointer rests on after about half a second, and not a moment sooner', () => {
      render(<Bar />);
      hover(button('pull'));
      pass(SHOW_TIP_MS - 1);
      expect(tooltip()).toBeNull();
      pass(1);
      expect(tooltip()).toHaveTextContent(PULL_TIP);
      expect(tooltip()).toHaveAttribute('id', TOOLTIP_ID);
      expect(SHOW_TIP_MS).toBeGreaterThanOrEqual(400);
      expect(SHOW_TIP_MS).toBeLessThanOrEqual(700);
    });

    it('shows nothing when the pointer moves on before the delay', () => {
      render(<Bar />);
      hover(button('pull'));
      pass(SHOW_TIP_MS - 1);
      pointTo(button('pull'), document.body);
      pass(SHOW_TIP_MS);
      expect(tooltip()).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('goes when the pointer leaves, and is gone once it has faded out', () => {
      render(<Bar />);
      shown(button('pull'));
      pointTo(button('pull'), document.body);
      pass(LEAVE_TIP_MS - 1);
      expect(tooltip()).toHaveTextContent(PULL_TIP);
      pass(1);
      expect(tooltip()).toBeNull();
    });

    it('the next tip along a toolbar shows at once, and so does one a moment after the last went', () => {
      render(<Bar />);
      shown(button('pull'));
      pointTo(button('pull'), button('push'));
      expect(tooltip()).toHaveTextContent(PUSH_TIP);
      pointTo(button('push'), document.body);
      pass(LEAVE_TIP_MS);
      expect(tooltip()).toBeNull();
      pass(WARM_TIP_MS - 1);
      hover(button('close'));
      expect(tooltip()).toHaveTextContent(CLOSE_TIP);
    });

    it('a tip a while after the last one went waits the delay again', () => {
      render(<Bar />);
      shown(button('pull'));
      pointTo(button('pull'), document.body);
      pass(LEAVE_TIP_MS + WARM_TIP_MS);
      hover(button('push'));
      expect(tooltip()).toBeNull();
      pass(SHOW_TIP_MS);
      expect(tooltip()).toHaveTextContent(PUSH_TIP);
    });

    it('stays while the pointer is on the tip itself, and goes when it leaves both', () => {
      render(<Bar />);
      shown(button('pull'));
      const shownTip = tooltip()!;
      pointTo(button('pull'), shownTip);
      pass(LEAVE_TIP_MS * 3);
      expect(tooltip()).toBe(shownTip);
      pointTo(shownTip, document.body);
      pass(LEAVE_TIP_MS);
      expect(tooltip()).toBeNull();
    });

    it('a disabled button that has no pointer events of its own still shows its tip', () => {
      render(
        <Page>
          <div className="probe__bar">
            <button type="button" className="tip-bar__push" disabled {...tip(NOTHING_TO_SEND)}>Push</button>
          </div>
        </Page>,
      );

      fireEvent.pointerOut(getElement('.probe__bar'), { relatedTarget: button('push') });
      pass(SHOW_TIP_MS);
      expect(tooltip()).toHaveTextContent(NOTHING_TO_SEND);
    });
  });

  describe('on focus', () => {
    it('shows at once when the keys moved the focus', () => {
      render(<Bar />);
      byKeys(button('push'));
      expect(tooltip()).toHaveTextContent(PUSH_TIP);
    });

    it('shows at once when Option+Tab, Safari\'s way to reach a button, moved the focus', () => {
      render(<Bar />);
      fireEvent.keyDown(document.body, { key: 'Tab', altKey: true });
      act(() => button('push').focus());
      expect(tooltip()).toHaveTextContent(PUSH_TIP);
    });

    it('shows nothing when a shortcut moved the focus', () => {
      render(<Bar />);
      fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
      act(() => button('push').focus());
      expect(tooltip()).toBeNull();
    });

    it('shows nothing when a click moved the focus', () => {
      render(<Bar />);
      fireEvent.pointerDown(button('push'));
      act(() => button('push').focus());
      pass(SHOW_TIP_MS);
      expect(tooltip()).toBeNull();
    });

    it('goes when the focus leaves', () => {
      render(<Bar />);
      byKeys(button('push'));
      act(() => button('push').blur());
      expect(tooltip()).toBeNull();
    });

    it('goes when the button is pressed with a key', () => {
      render(<Bar />);
      byKeys(button('push'));
      fireEvent.click(button('push'));
      expect(tooltip()).toBeNull();
    });
  });

  describe('it goes', () => {
    it('when the button is pressed, and comes back only once the pointer has left and returned', () => {
      render(<Bar />);
      shown(button('pull'));
      fireEvent.pointerDown(button('pull'));
      expect(tooltip()).toBeNull();
      fireEvent.pointerOver(button('pull'));
      pass(SHOW_TIP_MS);
      expect(tooltip()).toBeNull();
      pointTo(button('pull'), document.body);
      pass(LEAVE_TIP_MS + WARM_TIP_MS);
      shown(button('pull'));
      expect(tooltip()).toHaveTextContent(PULL_TIP);
    });

    it.each([
      ['the page scrolls', () => fireEvent.scroll(document.querySelector('main')!)],
      ['the wheel turns', () => fireEvent.wheel(button('pull'))],
      ['the window loses the focus', () => fireEvent.blur(window)],
    ])('when %s', (_, away) => {
      render(<Page><main><button type="button" className="tip-bar__pull" {...tip(PULL_TIP)}>Pull</button></main></Page>);
      shown(button('pull'));
      away();
      expect(tooltip()).toBeNull();
    });

    it('when its button leaves the page', async () => {
      const { rerender } = render(<Bar />);
      shown(button('pull'));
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
      shown(button('pull'));
      pointTo(button('pull'), document.body);
      pass(LEAVE_TIP_MS);
    };

    it('is placed first, then shown, so it eases in from where it starts', () => {
      render(<Bar />);
      shown(button('pull'));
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
      hover(button('pull'));
      expect(tooltip()).toBe(fading);
      expect(tooltip()).toHaveClass('tooltip--on');
      expect(tooltip()).not.toHaveClass('tooltip--leaving');
      await animations.end();
      expect(tooltip()).toHaveTextContent(PULL_TIP);
    });

    it('sent away as it fades in, the same tip fades out from where its fade was', () => {
      render(<Bar />);
      byKeys(button('push'));
      const fadingIn = tooltip();
      act(() => button('push').blur());
      expect(tooltip()).toBe(fadingIn);
      expect(tooltip()).toHaveClass('tooltip--leaving');
    });

    it('a tip gone before it was drawn is never drawn, and has no fade to play', () => {
      render(<Bar />);
      fireEvent.keyDown(document.body, { key: 'Tab' });

      act(() => {
        button('push').focus();
        button('push').blur();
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
            <button type="button" className="tip-bar__push" {...tip(PUSH_TIP)}>Push</button>
          </Dialog>
        </Page>,
      );

      shown(button('push'));
      fireEvent.keyDown(button('push'), { key: 'Escape' });
      expect(tooltip()).toBeNull();
      expect(onCancel).not.toHaveBeenCalled();
      fireEvent.keyDown(button('push'), { key: 'Escape' });
      expect(onCancel).toHaveBeenCalledOnce();
    });
  });

  it('shows the new words when its button\'s tip changes while it is shown', async () => {
    const chip = (words: string) => <Page><button type="button" className="tip-bar__chip" {...tip(words)}>so…</button></Page>;
    const { rerender } = render(chip(ADDRESS));
    shown(button('chip'));
    rerender(chip(COPIED));
    await act(async () => {});
    expect(tooltip()).toHaveTextContent(COPIED);
  });

  it('keeps the line breaks of its words', () => {
    render(<Page><span className="probe__lines" {...tip(TWO_LINES)}>one</span></Page>);
    shown(getElement('.probe__lines'));
    expect(tooltip()?.textContent).toBe(TWO_LINES);
  });

  describe('what it says to assistive technology', () => {
    it('describes a button that has words of its own while it shows, and no longer once gone', () => {
      render(<Bar />);
      shown(button('pull'));
      expect(button('pull')).toHaveAccessibleDescription(PULL_TIP);
      pointTo(button('pull'), document.body);
      pass(LEAVE_TIP_MS);
      expect(button('pull')).not.toHaveAttribute('aria-describedby');
    });

    it('does not describe a button named by the same words', () => {
      render(<Bar />);
      shown(button('close'));
      expect(button('close')).not.toHaveAttribute('aria-describedby');
    });

    it('keeps what already described the element, and gives it back after', () => {
      render(
        <Page>
          <button type="button" className="tip-bar__push" aria-describedby="why" {...tip(PUSH_TIP)}>Push</button>
          <p id="why">{NOTHING_TO_SEND}</p>
        </Page>,
      );

      shown(button('push'));
      expect(button('push')).toHaveAttribute('aria-describedby', `why ${TOOLTIP_ID}`);
      fireEvent.pointerDown(button('push'));
      expect(button('push')).toHaveAttribute('aria-describedby', 'why');
    });

    it('is a tooltip, drawn in the body as the dialogs are', () => {
      const { container } = render(<Bar />);
      shown(button('pull'));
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
    shown(button('pull'));
    expect(tooltip()).toHaveClass('tooltip', 'tooltip--below');
    expect(tooltip()).toHaveStyle({ left: '160px', top: '66px' });
  });

  it('leaves no listener and no timer behind once gone', () => {
    const { unmount } = render(<Bar />);
    hover(button('pull'));
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    const pull = document.createElement('button');
    pull.setAttribute('data-tip', PULL_TIP);
    document.body.append(pull);
    hover(pull);
    pass(SHOW_TIP_MS);
    expect(tooltip()).toBeNull();
    pull.remove();
  });
});
