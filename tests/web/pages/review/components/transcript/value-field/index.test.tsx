import { act, fireEvent, waitFor } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { describe, expect, it } from 'vitest';
import { EditingProvider } from '@contexts/editing';
import Transcript from '@pages/review/components/transcript';
import ValueField from '@pages/review/components/transcript/value-field';
import { reviewingAppState } from '../../../../../support/app-state';
import { getElement } from '../../../../../support/elements';
import fakeHttp, { ok } from '../../../../../support/fake-http';
import renderApp from '../../../../../support/render-app';
import { ReviewProviders, press } from '../../../../../support/review-probe';
import { registers } from '../../../../../support/registers';
import mountReview from '../../../../../support/mount-review';
import { findProbeReading } from '../../../../../support/probe-reading';

const PLACEHOLDER = 'Name';
const OTHER_PLACEHOLDER = 'Nom';
const GUESSED = 'Iwan';
const SURNAME = 'Petrenko';

const within = (ui: ComponentChildren) => (
  <ReviewProviders><EditingProvider>{ui}</EditingProvider></ReviewProviders>
);

const shown: { show: (ui: ComponentChildren) => void } = { show: () => {} };

const Shown = ({ first }: { first: ComponentChildren }) => {
  const [ui, setUi] = useState(first);

  useLayoutEffect(() => {
    shown.show = setUi;
  }, []);

  return <div>{ui}</div>;
};

const render = (ui: ComponentChildren) => {
  const rendered = renderApp(within(<Shown first={ui} />), {
    http: fakeHttp({ 'GET /api/books': ok([]) }), state: reviewingAppState(),
  });

  return { ...rendered, rerender: (next: ComponentChildren) => act(() => shown.show(next)) };
};

const field = (record: number, key: string) => (
  getElement(`.value[data-record="${record}"][data-key="${key}"]`)
);

const unfold = (part: string) => {
  fireEvent.click(getElement(`.part[data-part="${part}"] .part__head`));
};

const watch = (element: HTMLElement) => {
  const observer = new MutationObserver(() => {});
  observer.observe(element, { childList: true, subtree: true, characterData: true });

  return observer;
};

describe('<ValueField>', () => {
  it('is an editable plain-text value named by its record and key, with its placeholder', () => {
    render(
      <ValueField bookId="a" recordId="r1" recordIndex={4} fieldKey="fields.name" placeholder={PLACEHOLDER} text="" />,
    );

    const element = field(4, 'fields.name');
    expect(element.tagName).toBe('SPAN');
    expect(element).toHaveClass('value');
    expect(element).toHaveAttribute('contenteditable', 'plaintext-only');
    expect(element).toHaveAttribute('data-placeholder', PLACEHOLDER);
  });

  it('is not checked for spelling', () => {
    // WHY: jsdom has no spellcheck property, which a browser's element has and is given.
    Object.defineProperty(HTMLElement.prototype, 'spellcheck', {
      configurable: true, writable: true, value: true,
    });

    render(
      <ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="no" placeholder="no" text="1" />,
    );

    expect(field(0, 'no').spellcheck).toBe(false);
    Reflect.deleteProperty(HTMLElement.prototype, 'spellcheck');
  });

  it('shows its text with its marks', () => {
    render(
      <ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder={PLACEHOLDER} text="__Ivan__ P." />,
    );

    expect(field(0, 'fields.name').innerHTML)
      .toBe('<span class="mark mark--uncertain" data-kind="uncertain">Ivan</span> P.');
  });

  it('a new text is drawn in the same element', () => {
    const { rerender } = render(
      <ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder={PLACEHOLDER} text="Ivan" />,
    );

    const before = field(0, 'fields.name');
    rerender(<ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder={PLACEHOLDER} text={`~~${GUESSED}~~`} />);
    expect(field(0, 'fields.name')).toBe(before);
    expect(getElement('.mark--guess').textContent).toBe(GUESSED);
  });

  it('drawn again with the same text, its content is not written again', () => {
    const { rerender } = render(
      <ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder={PLACEHOLDER} text="__Ivan__" />,
    );

    const element = field(0, 'fields.name');
    const observer = watch(element);
    rerender(<ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder={OTHER_PLACEHOLDER} text="__Ivan__" />);
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
  });

  it('re-rendering the transcript does not rewrite a value\'s element when its text is unchanged', async () => {
    await mountReview(<Transcript />);
    unfold('p1');
    const element = field(0, 'fields.name');
    const mark = getElement('.mark', element);
    const observer = watch(element);
    fireEvent.mouseDown(field(1, 'fields.name'));
    await findProbeReading('record', 'r2');
    press('reopen');
    await findProbeReading('landed', 'placed#2');
    expect(field(0, 'fields.name')).toBe(element);
    expect(getElement('.mark', element)).toBe(mark);
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
  });

  it('a value whose text changed when the book was read again is drawn anew', async () => {
    let reads = 0;

    await mountReview(<Transcript />, {
      routes: {
        'GET /api/books/a': () => {
          reads += 1;

          return { status: 200, payload: { book: registers(reads > 1 ? `Ivan ~~${SURNAME}~~` : 'Ivan'), version: 'v1', done: [] } };
        },
      },
    });

    unfold('p1');
    press('reopen');
    await waitFor(() => expect(getElement('.mark--guess', field(0, 'fields.name')).textContent).toBe(SURNAME));
  });
});
