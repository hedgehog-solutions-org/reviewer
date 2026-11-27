// One part of the book (.part): a heading that folds and unfolds its records and carries
// the part's status, and the records under it.
import Dom from '../../../core/dom.js';
import Enums from '../../../core/enums.js';
import BookDocument, { type Part, PartStatus } from '../../../domain/book.js';
import type { Translator } from '../../../i18n/translator.js';

export default class PartHeading {
  constructor(readonly element: HTMLElement) {}

  // The part's section, its records not yet in it (see `body`).
  static create(part: Part, meta: string, i18n: Translator): PartHeading {
    const element = Dom.make('section', 'part');
    element.dataset.part = part.id;

    const head = Dom.make('div', 'part__head');
    head.setAttribute('role', 'button');
    head.tabIndex = 0;
    const status = Dom.make('select', 'part__status');
    status.title = i18n.t('statusTitle');
    Object.values(PartStatus).forEach((value) => {
      const option = Dom.make('option', '', i18n.t(value));
      option.value = value;
      status.append(option);
    });
    head.append(
      Dom.make('span', 'part__title', part.title || part.id),
      Dom.make('span', 'part__meta', meta),
      status,
    );

    const body = Dom.make('div', 'part__body');
    if (!part.records.length) body.append(Dom.make('div', 'part__empty', i18n.t('partEmpty')));

    element.append(head, body);
    const heading = new PartHeading(element);
    heading.setStatus(BookDocument.statusOf(part));
    return heading;
  }

  // The part an event happened in, if any.
  static around(target: EventTarget | null): PartHeading | null {
    const element = target instanceof Element ? target.closest<HTMLElement>('.part') : null;
    return element ? new PartHeading(element) : null;
  }

  get partId(): string {
    return this.element.dataset.part ?? '';
  }

  get head(): HTMLElement {
    return Dom.find('.part__head', this.element);
  }

  get body(): HTMLElement {
    return Dom.find('.part__body', this.element);
  }

  private get statusSelect(): HTMLSelectElement {
    return Dom.find<HTMLSelectElement>('.part__status', this.element);
  }

  // The status as the switch shows it, green when it is done.
  get status(): PartStatus {
    return Enums.parse(PartStatus, this.statusSelect.value) ?? PartStatus.Draft;
  }

  setStatus(status: PartStatus): void {
    this.statusSelect.value = status;
    this.statusSelect.classList.toggle('part__status--done', status === PartStatus.Done);
  }

  setMeta(text: string): void {
    Dom.find('.part__meta', this.element).textContent = text;
  }

  setOpen(open: boolean): void {
    this.body.hidden = !open;
    this.head.classList.toggle('part__head--open', open);
    this.head.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
}
