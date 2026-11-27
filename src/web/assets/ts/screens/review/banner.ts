// A message across the top of the transcript, gone after a few seconds.
import type ReviewElements from './review-elements.js';

export default class Banner {
  private static readonly SHOWN_FOR = 6000;

  private timer = 0;

  constructor(private readonly els: ReviewElements) {}

  show(message: string, isError = false): void {
    this.els.banner.textContent = message;
    this.els.banner.classList.toggle('banner--error', isError);
    this.els.banner.hidden = false;
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), Banner.SHOWN_FOR);
  }

  hide(): void {
    this.els.banner.hidden = true;
  }
}
