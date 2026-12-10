import dialogStack from '@hooks/dialog-stack';
import { TIP_ATTRIBUTE } from './tip';

export const TOOLTIP_ID = 'tooltip';
export const SHOW_TIP_MS = 500;
// WHY: along a toolbar the next tip shows at once, so long as the last one went a moment ago.
export const WARM_TIP_MS = 300;
// WHY: the pointer crosses the gap to the tip without the tip going.
export const LEAVE_TIP_MS = 100;

export interface TipView {
  show(trigger: HTMLElement, text: string): void;
  follow(): void;
  hide(): void;
}

// WHY: Safari sends the Enter that confirms a composition after it ends, marked only by 229.
const IME_KEY_CODE = 229;

const MODIFIERS: ReadonlySet<string> = new Set([
  'Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn',
]);

const EDITABLE = 'input:not([type="checkbox"]):not([type="radio"]), textarea, select, '
  + '[contenteditable]:not([contenteditable="false"])';

// WHY: what changes whether a trigger is drawn: its own words, or `hidden`, a class or a style.
const WATCHED = [TIP_ATTRIBUTE, 'hidden', 'class', 'style'];

const triggerOf = (target: EventTarget | null): HTMLElement | null => (
  target instanceof Element ? target.closest<HTMLElement>(`[${TIP_ATTRIBUTE}]`) : null
);

const textOf = (trigger: HTMLElement): string => trigger.getAttribute(TIP_ATTRIBUTE) ?? '';

// WHY: a trigger hidden, or inside something hidden, has no box: its tip would point at nothing.
const isDrawn = (trigger: HTMLElement): boolean => (
  trigger.isConnected && trigger.getClientRects().length > 0
);

const focusWithin = (trigger: HTMLElement): HTMLElement | null => {
  const focus = document.activeElement;

  return focus instanceof HTMLElement && trigger.contains(focus) ? focus : null;
};

const ownsEscape = (trigger: HTMLElement): boolean => {
  const focus = document.activeElement;

  return focusWithin(trigger) !== null || !(focus instanceof Element && focus.matches(EDITABLE));
};

const CAPTURE = { capture: true, passive: true };

interface Described {
  readonly element: HTMLElement;
  readonly before: string | null;
}

// WHY: one set of listeners on the document serves every element that carries a tip.
class TipTriggers {
  private trigger: HTMLElement | null = null;

  private text = '';

  private shown = false;

  private byFocus = false;

  private hiddenAt = Number.NEGATIVE_INFINITY;

  private dismissed: HTMLElement | null = null;

  private keyboard = false;

  private showTimer = 0;

  private leaveTimer = 0;

  private described: Described | null = null;

  private readonly watch = new MutationObserver((changes) => this.changed(changes));

  constructor(
    private readonly view: TipView,
    private readonly tooltip: () => HTMLElement | null,
  ) {}

  listen(): () => void {
    document.addEventListener('pointerover', this.onOver, CAPTURE);
    document.addEventListener('pointerout', this.onOut, CAPTURE);
    document.addEventListener('pointerdown', this.onPress, CAPTURE);
    document.addEventListener('click', this.onClick, CAPTURE);
    document.addEventListener('focusin', this.onFocus, CAPTURE);
    document.addEventListener('focusout', this.onBlur, CAPTURE);
    document.addEventListener('scroll', this.onScroll, CAPTURE);
    document.addEventListener('wheel', this.onAway, CAPTURE);
    // WHY: before the dialogs' own listener, which takes every key while one is open.
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('blur', this.onAway);
    const leaveDialogs = dialogStack.onJoin(this.onDialog);

    return () => {
      document.removeEventListener('pointerover', this.onOver, CAPTURE);
      document.removeEventListener('pointerout', this.onOut, CAPTURE);
      document.removeEventListener('pointerdown', this.onPress, CAPTURE);
      document.removeEventListener('click', this.onClick, CAPTURE);
      document.removeEventListener('focusin', this.onFocus, CAPTURE);
      document.removeEventListener('focusout', this.onBlur, CAPTURE);
      document.removeEventListener('scroll', this.onScroll, CAPTURE);
      document.removeEventListener('wheel', this.onAway, CAPTURE);
      window.removeEventListener('keydown', this.onKey, true);
      window.removeEventListener('blur', this.onAway);
      leaveDialogs();
      this.hide();
    };
  }

  private readonly onOver = (event: Event): void => this.pointerAt(event.target);

  // WHY: a disabled control may have no pointer events of its own; the one left names it.
  private readonly onOut = (event: Event): void => {
    this.pointerAt((event as PointerEvent).relatedTarget);
  };

  private readonly onPress = (event: Event): void => {
    this.keyboard = false;
    this.dismiss(triggerOf(event.target));
  };

  private readonly onClick = (event: Event): void => {
    const trigger = triggerOf(event.target);

    if (trigger !== null && trigger === this.trigger) {
      this.dismiss(trigger);
    }
  };

  // WHY: Safari before 15.4 has no :focus-visible: the last input says the keys moved the focus.
  private readonly onFocus = (event: Event): void => {
    const trigger = triggerOf(event.target);

    if (this.keyboard && trigger !== null) {
      this.dismissed = null;
      this.show(trigger, true);
    }
  };

  private readonly onBlur = (event: Event): void => {
    if (event.target instanceof Node && this.trigger?.contains(event.target)) {
      this.hide();
    }
  };

  // WHY: the focus brought into sight scrolls its place: the tip it showed follows, and stays.
  private readonly onScroll = (): void => {
    if (this.heldByFocus()) {
      this.view.follow();
    } else {
      this.hide();
    }
  };

  private readonly onAway = (): void => this.hide();

  // WHY: no tip stays over a dialog opened after it, and that dialog's Escape is its own.
  private readonly onDialog = (root: HTMLElement | null): void => {
    if (this.trigger !== null && !root?.contains(this.trigger)) {
      this.hide();
    }
  };

  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.isComposing || event.keyCode === IME_KEY_CODE) {
      return;
    }

    // WHY: a shortcut is no move of the focus, but Option+Tab is Safari's way to reach a button.
    this.keyboard = event.key === 'Tab' || !(event.metaKey || event.ctrlKey || event.altKey);
    const { trigger } = this;

    if (trigger === null || MODIFIERS.has(event.key) || event.key === 'Tab') {
      return;
    }

    // WHY: Escape takes only the tip when that is what the person looks at, not a field typed in.
    if (event.key === 'Escape' && this.shown && ownsEscape(trigger)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }

    this.dismiss(trigger);
  };

  private pointerAt(target: EventTarget | null): void {
    if (target instanceof Node && this.tooltip()?.contains(target)) {
      this.stay();

      return;
    }

    const trigger = triggerOf(target);

    if (trigger !== this.dismissed) {
      this.dismissed = null;
    }

    if (trigger === null || trigger === this.dismissed) {
      this.leave();
    } else if (trigger === this.trigger) {
      this.stay();
    } else if (this.shown || Date.now() - this.hiddenAt < WARM_TIP_MS) {
      this.show(trigger, false);
    } else {
      this.clearTimers();
      this.trigger = trigger;
      this.showTimer = window.setTimeout(() => this.show(trigger, false), SHOW_TIP_MS);
    }
  }

  private stay(): void {
    window.clearTimeout(this.leaveTimer);
    this.leaveTimer = 0;
  }

  // WHY: a tip the keys brought stays with the focus, whatever passes under a pointer left still.
  private leave(): void {
    if (this.heldByFocus()) {
      return;
    }

    if (!this.shown) {
      this.hide();
    } else if (this.leaveTimer === 0) {
      this.leaveTimer = window.setTimeout(() => this.hide(true), LEAVE_TIP_MS);
    }
  }

  private heldByFocus(): boolean {
    const { trigger } = this;

    return this.shown && this.byFocus && trigger !== null && focusWithin(trigger) !== null;
  }

  private dismiss(trigger: HTMLElement | null): void {
    this.dismissed = trigger;
    this.hide();
  }

  private show(trigger: HTMLElement, byFocus: boolean): void {
    this.clearTimers();
    const text = textOf(trigger);

    if (!isDrawn(trigger) || text === '') {
      this.hide();

      return;
    }

    this.undescribe();
    this.trigger = trigger;
    this.text = text;
    this.shown = true;
    this.byFocus = byFocus;
    this.describe(trigger, text);
    this.watch.disconnect();

    this.watch.observe(document.body, {
      childList: true, subtree: true, attributes: true, attributeFilter: WATCHED,
    });

    this.view.show(trigger, text);
  }

  private hide(warm = false): void {
    this.clearTimers();
    this.watch.disconnect();
    this.undescribe();

    if (this.shown) {
      this.view.hide();
      this.hiddenAt = warm ? Date.now() : Number.NEGATIVE_INFINITY;
    }

    this.trigger = null;
    this.shown = false;
    this.byFocus = false;
  }

  private changed(changes: readonly MutationRecord[]): void {
    const { trigger } = this;
    const tooltip = this.tooltip();

    if (trigger === null || changes.every((change) => tooltip?.contains(change.target))) {
      return;
    }

    if (!isDrawn(trigger)) {
      this.hide();
    } else if (textOf(trigger) !== this.text) {
      this.show(trigger, this.byFocus);
    }
  }

  private clearTimers(): void {
    window.clearTimeout(this.showTimer);
    window.clearTimeout(this.leaveTimer);
    this.showTimer = 0;
    this.leaveTimer = 0;
  }

  // WHY: the focus inside a trigger (a tick inside its label) is what a screen reader reads.
  private describe(trigger: HTMLElement, text: string): void {
    const element = focusWithin(trigger) ?? trigger;
    const name = element.getAttribute('aria-label') ?? element.textContent ?? '';

    // WHY: a tip that only repeats the element's name would be heard twice.
    if (name.includes(text)) {
      return;
    }

    const before = element.getAttribute('aria-describedby');
    element.setAttribute('aria-describedby', before ? `${before} ${TOOLTIP_ID}` : TOOLTIP_ID);
    this.described = { element, before };
  }

  private undescribe(): void {
    if (this.described === null) {
      return;
    }

    const { element, before } = this.described;
    this.described = null;

    if (before === null) {
      element.removeAttribute('aria-describedby');
    } else {
      element.setAttribute('aria-describedby', before);
    }
  }
}

export default TipTriggers;
