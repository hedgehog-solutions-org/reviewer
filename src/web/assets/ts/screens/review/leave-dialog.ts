// "This edit could not be saved": asked when leaving the screen with an edit the server
// refused.
import type ReviewElements from './review-elements.js';

export default class LeaveDialog {
  private answer: ((discard: boolean) => void) | null = null;

  // While the question is on screen the value still has the focus: no key may reach it,
  // and Escape goes back.
  private readonly onKey = (event: KeyboardEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') this.close(false);
  };

  constructor(private readonly els: ReviewElements) {}

  bind(): void {
    const { els } = this;
    // A press on the dialog must not take the focus from the value being edited.
    els.dialog.addEventListener('mousedown', (event) => event.preventDefault());
    els.dialogDiscard.addEventListener('click', () => this.close(true));
    els.dialogStay.addEventListener('click', () => this.close(false));
  }

  // Resolves to true to discard the edit, false to go back to it.
  ask(reason: string): Promise<boolean> {
    this.els.dialogReason.textContent = reason;
    this.els.dialog.hidden = false;
    document.addEventListener('keydown', this.onKey, true);
    return new Promise((resolve) => {
      this.answer = resolve;
    });
  }

  private close(discard: boolean): void {
    this.els.dialog.hidden = true;
    document.removeEventListener('keydown', this.onKey, true);
    this.answer?.(discard);
    this.answer = null;
  }
}
