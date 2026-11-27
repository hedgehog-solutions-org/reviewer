// One record of the book (.record): its Done tick, its number and date, then its fields.
import Dom from '../../../core/dom.js';
import BookDocument, { type BookRecord, type Part, RecordKey } from '../../../domain/book.js';
import RecordValues from '../../../domain/record-values.js';
import type { Translator } from '../../../i18n/translator.js';
import ValueField from './value-field.js';

export default class RecordCard {
  constructor(readonly element: HTMLElement) {}

  static create(
    part: Part,
    record: BookRecord,
    index: number,
    done: boolean,
    i18n: Translator,
  ): RecordCard {
    const values = new RecordValues(record);
    const value = (key: string, placeholder: string): HTMLElement => (
      ValueField.create(index, key, placeholder, values.get(key)).element);

    const element = Dom.make('div', 'record');
    element.dataset.record = String(index);

    const label = Dom.make('label', 'record__done');
    label.title = i18n.t('doneTitle');
    const tick = Dom.make('input', 'record__tick');
    tick.type = 'checkbox';
    label.append(tick, i18n.t('done'));

    const head = Dom.make('div', 'record__head');
    head.append('№ ', value(RecordKey.No, i18n.t('no')), ' · ', value(RecordKey.Date, i18n.t('date')));
    if (record.type) head.append(` · ${i18n.type(record.type)}`);

    const lines = part.fields.map((field, n) => {
      const name = BookDocument.fieldLabel(field, i18n.language);
      const line = Dom.make('div', n === 0 ? 'record__line record__line--main' : 'record__line');
      if (n > 0) line.append(Dom.make('span', 'record__label', `${name}: `));
      line.append(value(RecordValues.fieldKey(field), n === 0 ? name : '—'));
      return line;
    });

    element.append(label, head, ...lines);
    const card = new RecordCard(element);
    card.setDone(done);
    return card;
  }

  // The record card an event happened in, if any.
  static around(target: EventTarget | null): RecordCard | null {
    const element = target instanceof Element ? target.closest<HTMLElement>('.record') : null;
    return element ? new RecordCard(element) : null;
  }

  get index(): number {
    return Number(this.element.dataset.record);
  }

  private get tick(): HTMLInputElement {
    return Dom.find<HTMLInputElement>('.record__tick', this.element);
  }

  get ticked(): boolean {
    return this.tick.checked;
  }

  // Ticked as done: the tick, and the card greyed.
  setDone(done: boolean): void {
    this.tick.checked = done;
    this.element.classList.toggle('record--done', done);
  }

  setSelected(selected: boolean): void {
    this.element.classList.toggle('record--selected', selected);
  }

  // A tick the server refused goes back.
  untick(): void {
    this.tick.checked = !this.tick.checked;
  }

  get top(): number {
    return this.element.offsetTop;
  }

  scrollIntoView(): void {
    this.element.scrollIntoView({ block: 'start' });
  }
}
