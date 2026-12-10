import {
  act, cleanup, fireEvent, render, screen,
} from '@testing-library/preact';
import userEvent from '@testing-library/user-event';
import { useState } from 'preact/hooks';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import Dialog, { Box } from '@components/dialog';
import dialogStack from '@hooks/dialog-stack';
import { getElement } from '../../support/elements';
import runningAnimations, { type RunningAnimations } from '../../support/running-animations';

const SIGN_IN = 'Sign in';
const FIND = 'Find';
const PUBLISH = 'Publish';
const HISTORY = 'History';
const DETAILS = 'Details';
const LEAVE = 'Leave';
const PUSH = 'Push';
const SURE = 'Sure?';

const cancelled = (...names: string[]) => names;

describe('<Dialog>', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    expect(dialogStack.anyShown).toBe(false);
  });

  it('is named by its title and marked as a modal dialog', () => {
    render(<Dialog title={SIGN_IN} className="sign-in" onCancel={vi.fn()}><p>body</p></Dialog>);
    const dialog = getElement('.dialog');
    expect(dialog).toHaveAccessibleName(SIGN_IN);
    expect(dialog).toHaveAttribute('role', 'dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveClass('dialog', 'sign-in');
    expect(dialog.querySelector('.dialog__box > h3.dialog__title')).toBe(getElement('.dialog__title', dialog));
    expect(getElement('.dialog__title', dialog).textContent).toBe(SIGN_IN);
  });

  it('a dialog is shown at the end of the page, not inside the component that opened it', () => {
    const { container } = render(
      <div className="opener"><Dialog title={FIND} onCancel={vi.fn()}><p>body</p></Dialog></div>,
    );

    const dialog = getElement('.dialog');
    expect(container.querySelector('.opener')).toBeEmptyDOMElement();
    expect(dialog.parentElement).toBe(document.body);
    expect(document.body.lastElementChild).toBe(dialog);
  });

  it('leaves nothing at the end of the page once it is closed', () => {
    const { unmount } = render(<Dialog title={FIND} onCancel={vi.fn()} />);
    unmount();
    expect(document.body.querySelector('.dialog')).toBeNull();
  });

  it('as a form it is a box that does not validate itself and submits', async () => {
    const onSubmit = vi.fn((event: Event) => event.preventDefault());

    render(
      <Dialog title={SIGN_IN} as={Box.Form} boxClassName="sign-in__form" onSubmit={onSubmit} onCancel={vi.fn()}>
        <button type="submit" className="probe__send">Send</button>
      </Dialog>,
    );

    const form = getElement('.dialog').querySelector('form.dialog__box.sign-in__form');
    expect(form).toHaveAttribute('novalidate');
    await userEvent.setup().click(getElement('.probe__send'));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('leaves out its title when the caller draws its own header, and stays named', () => {
    render(
      <Dialog title={HISTORY} hideTitle onCancel={vi.fn()}>
        <header><h3 className="dialog__title history__title">{HISTORY}</h3></header>
      </Dialog>,
    );

    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(getElement('.dialog__title')).toHaveClass('history__title');
    expect(getElement('.dialog')).toHaveAccessibleName(HISTORY);
  });

  it('puts the extra classes on its title when asked', () => {
    render(<Dialog title={DETAILS} titleClassName="details__title" onCancel={vi.fn()} />);
    expect(getElement('.dialog__title')).toHaveClass('dialog__title', 'details__title');
  });

  it('Escape cancels the topmost dialog only', async () => {
    const user = userEvent.setup();
    const calls: string[] = [];

    render(
      <>
        <Dialog title={PUBLISH} onCancel={() => calls.push('publish')} />
        <Dialog title={SIGN_IN} onCancel={() => calls.push('sign-in')} />
      </>,
    );

    await user.keyboard('{Escape}');
    expect(calls).toEqual(cancelled('sign-in'));
  });

  it('Escape does nothing while the dialog may not be cancelled', async () => {
    const onCancel = vi.fn();
    render(<Dialog title={PUBLISH} mayCancel={false} onCancel={onCancel} />);
    await userEvent.setup().keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('Tab from the last control goes to the first, Shift+Tab from the first to the last', async () => {
    const user = userEvent.setup();

    render(
      <Dialog title={LEAVE} onCancel={vi.fn()}>
        <button type="button" className="probe__first">First</button>
        <button type="button" className="probe__last">Last</button>
      </Dialog>,
    );

    const first = getElement('.probe__first');
    const last = getElement('.probe__last');
    last.focus();
    await user.tab();
    expect(first).toHaveFocus();
    await user.tab({ shift: true });
    expect(last).toHaveFocus();
  });

  it('Tab skips disabled controls and controls that are not shown', async () => {
    const user = userEvent.setup();

    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function rects(this: HTMLElement) {
      return (this.hasAttribute('data-gone') ? [] : [{}]) as unknown as DOMRectList;
    });

    render(
      <Dialog title={LEAVE} onCancel={vi.fn()}>
        <button type="button" className="probe__first">First</button>
        <button type="button" className="probe__last">Last</button>
        <button type="button" className="probe__off" disabled>Off</button>
        <button type="button" className="probe__gone" data-gone>Gone</button>
      </Dialog>,
    );

    getElement('.probe__last').focus();
    await user.tab();
    expect(getElement('.probe__first')).toHaveFocus();
  });

  it('Tab brings the focus in when it is outside the dialog', async () => {
    const user = userEvent.setup();

    render(
      <>
        <button type="button" className="probe__page">Page</button>
        <Dialog title={LEAVE} onCancel={vi.fn()}><button type="button" className="probe__inside">Inside</button></Dialog>
      </>,
    );

    getElement('.probe__page').focus();
    await user.tab();
    expect(getElement('.probe__inside')).toHaveFocus();
  });

  it('a key pressed outside the topmost dialog does not reach the page under it', async () => {
    const user = userEvent.setup();
    const page = vi.fn();
    document.addEventListener('keydown', page);

    render(
      <>
        <button type="button" className="probe__page">Page</button>
        <Dialog title={LEAVE} onCancel={vi.fn()}><button type="button" className="probe__inside">Inside</button></Dialog>
      </>,
    );

    getElement('.probe__page').focus();
    await user.keyboard('j');
    document.removeEventListener('keydown', page);
    expect(page).not.toHaveBeenCalled();
  });

  it('a key outside the topmost dialog is refused its default action', () => {
    render(
      <>
        <button type="button" className="probe__page">Page</button>
        <Dialog title={LEAVE} onCancel={vi.fn()} />
      </>,
    );

    const event = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true });
    getElement('.probe__page').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('a key in the dialog own field keeps what it does there', async () => {
    const user = userEvent.setup();
    render(<Dialog title={SIGN_IN} onCancel={vi.fn()}><input className="probe__email" /></Dialog>);
    await user.type(getElement('.probe__email'), 'ab');
    expect(getElement('.probe__email')).toHaveValue('ab');
  });

  it('a key in the field of a dialog under the topmost is not kept', async () => {
    const user = userEvent.setup();

    render(
      <>
        <Dialog title={PUBLISH} onCancel={vi.fn()}><input className="probe__repository" /></Dialog>
        <Dialog title={SIGN_IN} onCancel={vi.fn()} />
      </>,
    );

    await user.type(getElement('.probe__repository'), 'ab');
    expect(getElement('.probe__repository')).toHaveValue('');
  });

  it('a key pressed in the topmost dialog reaches the dialog’s own handler', async () => {
    const user = userEvent.setup();
    const keys: string[] = [];

    render(
      <Dialog title={PUSH} onCancel={vi.fn()} onKey={(event) => keys.push(event.key)}>
        <button type="button" className="probe__inside">Inside</button>
      </Dialog>,
    );

    getElement('.probe__inside').focus();
    await user.keyboard('{ArrowDown}');
    expect(keys).toEqual(['ArrowDown']);
  });

  it('a key pressed outside the topmost dialog does not reach the dialog’s own handler', async () => {
    const user = userEvent.setup();
    const keys: string[] = [];

    render(
      <>
        <button type="button" className="probe__page">Page</button>
        <Dialog title={PUSH} onCancel={vi.fn()} onKey={(event) => keys.push(event.key)} />
      </>,
    );

    getElement('.probe__page').focus();
    await user.keyboard('{ArrowDown}');
    expect(keys).toEqual([]);
  });

  it('Escape and Tab stay the dialog’s, not its own handler’s', async () => {
    const user = userEvent.setup();
    const keys: string[] = [];
    const cancel = vi.fn();

    render(
      <Dialog title={PUSH} onCancel={cancel} onKey={(event) => keys.push(event.key)}>
        <button type="button" className="probe__inside">Inside</button>
      </Dialog>,
    );

    getElement('.probe__inside').focus();
    await user.keyboard('{Tab}{Escape}');
    expect(keys).toEqual([]);
    expect(cancel).toHaveBeenCalled();
  });

  it('closing a dialog gives the focus back to where it was', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const view = render(<Dialog title={LEAVE} onCancel={vi.fn()}><button type="button" className="probe__inside">Inside</button></Dialog>);
    getElement('.probe__inside').focus();
    view.unmount();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it('closing a dialog does not focus an opener that is gone', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const focus = vi.spyOn(opener, 'focus');
    const view = render(<Dialog title={LEAVE} onCancel={vi.fn()} />);
    opener.remove();
    view.unmount();
    expect(focus).not.toHaveBeenCalled();
  });

  it('the focus goes back without scrolling the page', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const focus = vi.spyOn(opener, 'focus');
    render(<Dialog title={LEAVE} onCancel={vi.fn()} />).unmount();
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    opener.remove();
  });

  it('after the topmost closes the dialog under it has the keys', async () => {
    const user = userEvent.setup();
    const calls: string[] = [];

    const Pair = () => {
      const [top, setTop] = useState(true);

      return (
        <>
          <Dialog title={PUBLISH} onCancel={() => calls.push('publish')} />
          {top && <Dialog title={SIGN_IN} onCancel={() => setTop(false)} />}
        </>
      );
    };

    render(<Pair />);
    await user.keyboard('{Escape}');
    await user.keyboard('{Escape}');
    expect(calls).toEqual(cancelled('publish'));
  });

  it('Escape goes to a dialog\'s own answer to it when it has one, and leaving the page still cancels it', async () => {
    const calls: string[] = [];

    render(
      <Dialog title={DETAILS} onEscape={() => calls.push('escape')} onCancel={() => calls.push('cancel')} />,
    );

    await userEvent.setup().keyboard('{Escape}');
    expect(calls).toEqual(['escape']);
    dialogStack.cancelAll();
    expect(calls).toEqual(['escape', 'cancel']);
  });

  it('leaving the page answers every open dialog as cancelled, topmost first', () => {
    const calls: string[] = [];

    render(
      <>
        <Dialog title={PUBLISH} onCancel={() => calls.push('publish')} />
        <Dialog title={SIGN_IN} onCancel={() => calls.push('sign-in')} />
      </>,
    );

    dialogStack.cancelAll();
    expect(calls).toEqual(cancelled('sign-in', 'publish'));
  });

  it('leaving the page answers as cancelled even a dialog that may not be cancelled', () => {
    const onCancel = vi.fn();
    render(<Dialog title={PUBLISH} mayCancel={false} onCancel={onCancel} />);
    dialogStack.cancelAll();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('a press on a dialog that keeps the focus does not take it from where it is', () => {
    render(<Dialog title={LEAVE} onCancel={vi.fn()} keepsFocus><p className="probe__why">Why</p></Dialog>);
    expect(fireEvent.mouseDown(getElement('.probe__why'))).toBe(false);
  });

  it('a press on a dialog takes the focus as usual', () => {
    render(<Dialog title={LEAVE} onCancel={vi.fn()}><p className="probe__why">Why</p></Dialog>);
    expect(fireEvent.mouseDown(getElement('.probe__why'))).toBe(true);
  });

  it('two dialogs closed together give the focus back to where the first was opened from', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();

    const Stacked = () => {
      const [shown, setShown] = useState(1);

      return (
        <>
          {shown > 0 && (
            <Dialog title={PUBLISH} onCancel={() => setShown(0)}>
              <button type="button" className="probe__open-sign-in" onClick={() => setShown(2)}>Sign in</button>
            </Dialog>
          )}
          {shown > 1 && <Dialog title={SIGN_IN} onCancel={() => setShown(0)} />}
        </>
      );
    };

    render(<Stacked />);
    const inner = getElement('.probe__open-sign-in');
    inner.focus();
    act(() => inner.click());
    act(() => dialogStack.cancelAll());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
    opener.remove();
  });

  it('leaving the page answers each dialog once, even as they close on being answered', () => {
    const Both = () => {
      const [shown, setShown] = useState(true);

      return shown ? <Dialog title={PUBLISH} onCancel={() => setShown(false)} /> : null;
    };

    render(<Both />);
    act(() => dialogStack.cancelAll());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('knows whether any dialog is open', () => {
    expect(dialogStack.anyShown).toBe(false);
    const dialog = render(<Dialog title={LEAVE} onCancel={vi.fn()} />);
    expect(dialogStack.anyShown).toBe(true);
    act(() => dialog.unmount());
    expect(dialogStack.anyShown).toBe(false);
  });

  it('takes no keys once the last dialog is closed', () => {
    render(<Dialog title={LEAVE} onCancel={vi.fn()} />).unmount();
    const event = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('says it is busy while its work runs, and nothing of it otherwise', () => {
    const { rerender } = render(<Dialog title={PUSH} onCancel={vi.fn()} busy />);
    expect(getElement('.dialog')).toHaveAttribute('aria-busy', 'true');
    rerender(<Dialog title={PUSH} onCancel={vi.fn()} busy={false} />);
    expect(getElement('.dialog')).toHaveAttribute('aria-busy', 'false');
    rerender(<Dialog title={PUSH} onCancel={vi.fn()} />);
    expect(getElement('.dialog')).not.toHaveAttribute('aria-busy');
  });

  describe('closed where its exit is animated', () => {
    let animations: RunningAnimations;

    beforeEach(() => {
      animations = runningAnimations((element) => element.matches('.dialog'));
    });

    afterEach(async () => {
      await animations.end();
      animations.remove();
    });

    const closing = () => document.body.querySelector('.dialog[data-closing]');

    it('a copy of it stays, marked as closing, until its exit animation ends', async () => {
      const view = render(<Dialog title={LEAVE} className="leave" onCancel={vi.fn()}><p>{SURE}</p></Dialog>);
      view.unmount();
      expect(closing()).toHaveClass('dialog', 'leave');
      expect(closing()).toHaveTextContent(SURE);
      await animations.end();
      expect(document.body.querySelector('.dialog')).toBeNull();
    });

    it('the copy is no dialog to anyone: it is inert and hidden from assistive technology', () => {
      render(<Dialog title={LEAVE} onCancel={vi.fn()} />).unmount();
      expect(closing()).toHaveAttribute('inert');
      expect(closing()).toHaveAttribute('aria-hidden', 'true');
      expect(closing()).not.toHaveAttribute('role');
      expect(closing()).not.toHaveAttribute('aria-modal');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('opened again while the copy fades, it is the one dialog there, after the copy and so over it', () => {
      const Shown = ({ open }: { open: boolean }) => (
        open ? <Dialog title={LEAVE} onCancel={vi.fn()} /> : null
      );

      const view = render(<Shown open />);
      view.rerender(<Shown open={false} />);
      const copy = closing();
      view.rerender(<Shown open />);
      const dialog = getElement('.dialog');
      expect(dialog).not.toHaveAttribute('data-closing');
      expect([...document.body.querySelectorAll('.dialog')]).toEqual([copy, dialog]);
      view.unmount();
    });

    it('it has left the stack and given the focus back before the copy is gone', async () => {
      const onCancel = vi.fn();
      const opener = document.createElement('button');
      document.body.append(opener);
      opener.focus();
      render(<Dialog title={LEAVE} onCancel={onCancel} />).unmount();
      expect(closing()).not.toBeNull();
      expect(dialogStack.anyShown).toBe(false);
      expect(opener).toHaveFocus();
      await userEvent.setup().keyboard('{Escape}');
      expect(onCancel).not.toHaveBeenCalled();
      opener.remove();
    });

    it('the dialog under it has the keys while the copy of the topmost fades', async () => {
      const calls: string[] = [];
      render(<Dialog title={PUBLISH} onCancel={() => calls.push('publish')} />);
      const top = render(<Dialog title={SIGN_IN} onCancel={() => calls.push('sign-in')} />);
      top.unmount();
      expect(closing()).not.toBeNull();
      await userEvent.setup().keyboard('{Escape}');
      expect(calls).toEqual(cancelled('publish'));
    });
  });
});
