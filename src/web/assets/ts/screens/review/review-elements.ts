// The review screen's fixed elements, and finding the drawn ones.
import Dom from '../../core/dom.js';
import PartHeading from './views/part-heading.js';
import RecordCard from './views/record-card.js';
import ValueField from './views/value-field.js';

export default class ReviewElements {
  readonly review = Dom.find('.review');

  readonly back = Dom.find<HTMLButtonElement>('.topbar__back');

  readonly folder = Dom.find('.topbar__folder');

  readonly panes = Dom.find('.panes');

  readonly divider = Dom.find('.panes__divider');

  readonly scanPane = Dom.find('.scan');

  readonly scan = Dom.find<HTMLImageElement>('.scan__image');

  readonly noScan = Dom.find('.scan__empty');

  readonly scanBar = Dom.find('.scan__bar');

  readonly panel = Dom.find('.panel');

  readonly books = Dom.find<HTMLSelectElement>('.panel__books');

  readonly position = Dom.find('.panel__position');

  readonly progress = Dom.find('.panel__progress');

  readonly count = Dom.find('.panel__count');

  readonly prevBook = Dom.find<HTMLButtonElement>('.panel__button--prev-book');

  readonly nextBook = Dom.find<HTMLButtonElement>('.panel__button--next-book');

  readonly prevIssue = Dom.find<HTMLButtonElement>('.panel__button--prev-issue');

  readonly nextIssue = Dom.find<HTMLButtonElement>('.panel__button--next-issue');

  readonly dismiss = Dom.find<HTMLButtonElement>('.panel__button--dismiss');

  readonly markUncertain = Dom.find<HTMLButtonElement>('.panel__button--uncertain');

  readonly markGuess = Dom.find<HTMLButtonElement>('.panel__button--guess');

  readonly markUnreadable = Dom.find<HTMLButtonElement>('.panel__button--unreadable');

  readonly banner = Dom.find('.banner');

  readonly transcript = Dom.find('.transcript');

  readonly dialog = Dom.find('.dialog');

  readonly dialogReason = Dom.find('.dialog__reason');

  readonly dialogDiscard = Dom.find<HTMLButtonElement>('.dialog__button--discard');

  readonly dialogStay = Dom.find<HTMLButtonElement>('.dialog__button--primary');

  get scanShown(): boolean {
    return !this.scan.hidden;
  }

  recordCard(index: number): RecordCard | null {
    const element = this.transcript.querySelector<HTMLElement>(`.record[data-record="${index}"]`);
    return element ? new RecordCard(element) : null;
  }

  recordCards(): RecordCard[] {
    return Dom.findAll('.record', this.transcript).map((element) => new RecordCard(element));
  }

  valueField(record: number, key: string): ValueField | null {
    const selector = `.value[data-record="${record}"][data-key="${CSS.escape(key)}"]`;
    const element = this.transcript.querySelector<HTMLElement>(selector);
    return element ? new ValueField(element) : null;
  }

  partHeading(partId: string): PartHeading | null {
    const selector = `.part[data-part="${CSS.escape(partId)}"]`;
    const element = this.transcript.querySelector<HTMLElement>(selector);
    return element ? new PartHeading(element) : null;
  }

  partHeadings(): PartHeading[] {
    return Dom.findAll('.part', this.transcript).map((element) => new PartHeading(element));
  }

  // Every doubt mark of the open book, in document order.
  marks(): HTMLElement[] {
    return Dom.findAll('.mark', this.transcript);
  }
}
