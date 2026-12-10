import { act, fireEvent, screen } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useState } from 'preact/hooks';
import { describe, expect, it } from 'vitest';
import { EditingProvider } from '@contexts/editing';
import Transcript from '@pages/review/components/transcript';
import ValueField from '@pages/review/components/transcript/value-field';
import { reviewingAppState } from '../../../../../support/app-state';
import fakeHttp, { ok } from '../../../../../support/fake-http';
import renderApp from '../../../../../support/render-app';
import { ReviewProviders, press } from '../../../../../support/review-probe';
import { registers } from '../../../../../support/registers';
import mountReview from '../../../../../support/mount-review';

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

const field = (container: Element, record: number, key: string) => (
  container.querySelector<HTMLElement>(`.value[data-record="${record}"][data-key="${key}"]`)!
);

const unfold = (container: Element, part: string) => {
  fireEvent.click(container.querySelector(`.part[data-part="${part}"] .part__head`)!);
};

const watch = (element: HTMLElement) => {
  const observer = new MutationObserver(() => {});
  observer.observe(element, { childList: true, subtree: true, characterData: true });

  return observer;
};

describe('a value field', () => {
  it('is an editable plain-text value named by its record and key, with its placeholder', () => {
    const { container } = render(
      <ValueField bookId="a" recordId="r1" recordIndex={4} fieldKey="fields.name" placeholder="Name" text="" />,
    );

    const element = field(container, 4, 'fields.name');
    expect(element.tagName).toBe('SPAN');
    expect(element).toHaveClass('value');
    expect(element).toHaveAttribute('contenteditable', 'plaintext-only');
    expect(element).toHaveAttribute('data-placeholder', 'Name');
  });

  it('is not checked for spelling', () => {
    // WHY: jsdom has no spellcheck property, which a browser's element has and is given.
    Object.defineProperty(HTMLElement.prototype, 'spellcheck', {
      configurable: true, writable: true, value: true,
    });

    const { container } = render(
      <ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="no" placeholder="no" text="1" />,
    );

    expect(field(container, 0, 'no').spellcheck).toBe(false);
    Reflect.deleteProperty(HTMLElement.prototype, 'spellcheck');
  });

  it('shows its text with its marks', () => {
    const { container } = render(
      <ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder="Name" text="__Ivan__ P." />,
    );

    expect(field(container, 0, 'fields.name').innerHTML)
      .toBe('<span class="mark mark--uncertain" data-kind="uncertain">Ivan</span> P.');
  });

  it('a new text is drawn in the same element', () => {
    const { container, rerender } = render(
      <ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder="Name" text="Ivan" />,
    );

    const before = field(container, 0, 'fields.name');
    rerender(<ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder="Name" text="~~Iwan~~" />);
    expect(field(container, 0, 'fields.name')).toBe(before);
    expect(screen.getByText('Iwan')).toHaveClass('mark--guess');
  });

  it('drawn again with the same text, its content is not written again', () => {
    const { container, rerender } = render(
      <ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder="Name" text="__Ivan__" />,
    );

    const element = field(container, 0, 'fields.name');
    const observer = watch(element);
    rerender(<ValueField bookId="a" recordId="r1" recordIndex={0} fieldKey="fields.name" placeholder="Nom" text="__Ivan__" />);
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
  });

  it('re-rendering the transcript does not rewrite a value\'s element when its text is unchanged', async () => {
    const { container } = await mountReview(<Transcript />);
    unfold(container, 'p1');
    const element = field(container, 0, 'fields.name');
    const mark = element.querySelector('.mark');
    const observer = watch(element);
    fireEvent.mouseDown(field(container, 1, 'fields.name'));
    expect(await screen.findByText('record: r2')).toBeInTheDocument();
    press('reopen');
    expect(await screen.findByText(/landed: placed#2/)).toBeInTheDocument();
    expect(field(container, 0, 'fields.name')).toBe(element);
    expect(element.querySelector('.mark')).toBe(mark);
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
  });

  it('a value whose text changed when the book was read again is drawn anew', async () => {
    let reads = 0;

    const { container } = await mountReview(<Transcript />, {
      routes: {
        'GET /api/books/a': () => {
          reads += 1;

          return { status: 200, payload: { book: registers(reads > 1 ? 'Ivan ~~Petrenko~~' : 'Ivan'), version: 'v1', done: [] } };
        },
      },
    });

    unfold(container, 'p1');
    press('reopen');
    expect(await screen.findByText('Petrenko')).toHaveClass('mark--guess');
  });
});
