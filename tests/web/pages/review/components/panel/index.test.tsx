import { fireEvent, screen, waitFor } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { describe, expect, it } from 'vitest';
import type { BookEntry } from '@typings/book';
import { DetailsProvider } from '@contexts/details';
import { EditingProvider } from '@contexts/editing';
import { FindProvider } from '@contexts/find';
import { IssuesProvider } from '@contexts/issues';
import { SyncProvider } from '@contexts/sync';
import Panel from '@pages/review/components/panel';
import { reviewingAppState } from '../../../../support/app-state';
import { entry, onePart, payload } from '../../../../support/books';
import { registers } from '../../../../support/registers';
import fakeHttp, { type Route, ok } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import { ReviewProbe, ReviewProviders, press } from '../../../../support/review-probe';
import tipOf from '../../../../support/tips';
import { getElement } from '../../../../support/elements';

const WithIssues = ({ children }: { children: ComponentChildren }) => (
  <EditingProvider>
    <SyncProvider>
      <DetailsProvider>
        <IssuesProvider><FindProvider>{children}</FindProvider></IssuesProvider>
      </DetailsProvider>
    </SyncProvider>
  </EditingProvider>
);

const BOOKS = [
  entry('a', { title: 'Births', issues: 2 }),
  entry('b', { title: 'Deaths', error: true }),
  entry('c', { title: 'Marriages' }),
];

const mount = async (books: readonly BookEntry[] = BOOKS, more: Record<string, Route> = {}) => {
  const http = fakeHttp({
    'GET /api/books': ok(books),
    'GET /api/books/a': ok(payload(registers())),
    'GET /api/books/c': ok(payload(onePart('Marriages'), { done: ['d1', 'd2'] })),
    ...more,
  });

  const ui = (
    <ReviewProviders>
      <WithIssues><Panel /></WithIssues>
      <ReviewProbe />
    </ReviewProviders>
  );

  const rendered = renderApp(ui, { http, state: reviewingAppState() });
  await screen.findByText('book: a at 0');

  return { http, ...rendered };
};

const list = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Book' });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const PREVIOUS = /^Previous issue/;
const NEXT = /^Next issue/;

describe('the panel', () => {
  describe('the list of books', () => {
    it('names each book of the folder, the open one chosen', async () => {
      await mount();

      expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
        'a — Births 1946 (0/3 done, 3 issues)',
        'b — the transcript cannot be read',
        'c — Marriages (0/3 done, 0 issues)',
      ]);

      expect(list().value).toBe('0');
    });

    it('the open book is said to have the issues its values hold now', async () => {
      await mount([entry('a', { title: 'Births', issues: 7 })]);
      expect(screen.getByRole('option')).toHaveTextContent('3 issues');
    });

    it('a book that cannot be read cannot be chosen', async () => {
      await mount();
      expect(screen.getByRole('option', { name: 'b — the transcript cannot be read' })).toBeDisabled();
    });

    it('choosing a book in the list opens it', async () => {
      const { user } = await mount();
      await user.selectOptions(list(), 'c — Marriages (0/3 done, 0 issues)');
      expect(await screen.findByText('book: c at 2')).toBeInTheDocument();
      expect(list().value).toBe('2');
    });

    it('a book chosen that does not open leaves the list on the open book', async () => {
      const refused = { status: 422, payload: { error: 'Broken.' } };
      const { user } = await mount(BOOKS, { 'GET /api/books/c': refused });
      await user.selectOptions(list(), 'c — Marriages (0/3 done, 0 issues)');
      await screen.findByText('notice: Cannot open c: Broken. (error)');
      await waitFor(() => expect(list().value).toBe('0'));
    });

    it('the list waits while an action holds the transcript', async () => {
      await mount();
      press('lock');
      await waitFor(() => expect(list()).toBeDisabled());
    });
  });

  describe('the progress', () => {
    it('says how many records of the open book are done', async () => {
      await mount();
      const progress = getElement('.panel__progress');
      expect(tipOf(progress)).toBe('Records ticked as done in this book');
      expect(progress).toHaveTextContent('0 / 3 done');
    });

    it('a book with every record done is shown complete', async () => {
      const { user } = await mount();
      await user.selectOptions(list(), 'c — Marriages (0/3 done, 0 issues)');
      await screen.findByText('book: c at 2');
      const progress = getElement('.panel__progress');
      expect(tipOf(progress)).toBe('Records ticked as done in this book');
      expect(progress).toHaveTextContent('2 / 2 done');
      expect(progress).toHaveClass('panel__progress--complete');
    });

    it('no progress is shown while no book is open', async () => {
      const http = fakeHttp({ 'GET /api/books': ok([]) });

      const ui = (
        <ReviewProviders>
          <WithIssues><Panel /></WithIssues>
          <ReviewProbe />
        </ReviewProviders>
      );

      const { container } = renderApp(ui, { http, state: reviewingAppState() });
      await screen.findByText('listed: yes');
      expect(container.querySelector('.panel__progress')).not.toBeVisible();
    });
  });

  describe('the issue buttons', () => {
    it('previous and next issue can be pressed when a book of the folder has issues', async () => {
      await mount();
      expect(button(PREVIOUS)).toBeEnabled();
      expect(button(NEXT)).toBeEnabled();
    });

    it('previous and next issue are glyphs named by their tips, keys and all', async () => {
      await mount();
      expect(button('Previous issue (Alt+↑ or Shift+F7)')).toHaveTextContent('▲');
      expect(tipOf(button(NEXT))).toBe('Next issue (Alt+↓ or F7)');
      expect(button('Next issue (Alt+↓ or F7)')).toHaveTextContent('▼');
    });

    it('previous and next issue wait when no readable book has an issue, the open one counted as it is now', async () => {
      const books = [entry('a', { issues: 2 }), entry('b', { error: true, issues: 4 })];
      await mount(books, { 'GET /api/books/a': ok(payload()) });
      expect(button(PREVIOUS)).toBeDisabled();
      expect(button(NEXT)).toBeDisabled();
    });

    it('the marking buttons say what each does and its keys', async () => {
      await mount();
      expect(tipOf(getElement('.panel__button--uncertain'))).toMatch(/^Mark the selected text as uncertain \((⌘|Ctrl\+)U\)$/);
      expect(tipOf(getElement('.panel__button--guess'))).toMatch(/^Mark the selected text as a guess .* \((⌘|Ctrl\+)G\)$/);
      expect(tipOf(getElement('.panel__button--unreadable'))).toMatch(/^Insert \[unreadable\] .* \((⌘|Ctrl\+)R\)$/);
    });

    it('dismiss and the marking buttons wait while no mark or text is chosen', async () => {
      await mount();
      expect(tipOf(getElement('.panel__button--dismiss'))).toBe('Dismiss: the reading is right (Ctrl+D)');
      expect(getElement('.panel__button--dismiss')).toBeDisabled();
      expect(getElement('.panel__button--uncertain')).toBeDisabled();
      expect(getElement('.panel__button--guess')).toBeDisabled();
      expect(getElement('.panel__button--unreadable')).toBeDisabled();
    });

    it('next issue selects the record of the next issue, and dismiss can act on its mark', async () => {
      const { user } = await mount();
      await user.click(button(NEXT));
      await user.click(button(NEXT));
      expect(await screen.findByText('record: r2')).toBeInTheDocument();
      expect(tipOf(getElement('.panel__button--dismiss'))).toBe('Dismiss: the reading is right (Ctrl+D)');
      expect(getElement('.panel__button--dismiss')).toBeEnabled();
    });

    it('previous issue from before the first goes round to the last issue', async () => {
      const { user } = await mount();
      await user.click(button(PREVIOUS));
      expect(await screen.findByText('record: r3')).toBeInTheDocument();
    });

    it('the dismiss button on an [unreadable] says to type over it and waits', async () => {
      const { user } = await mount();
      await user.click(button(PREVIOUS));
      await screen.findByText('record: r3');
      expect(tipOf(getElement('.panel__button--dismiss'))).toBe('Type the reading over it, or delete it');
      expect(getElement('.panel__button--dismiss')).toBeDisabled();
    });

    it('pressing a panel button leaves the focus and the selection where they were', async () => {
      await mount();
      expect(fireEvent.mouseDown(button(NEXT))).toBe(false);
      expect(fireEvent.mouseDown(list())).toBe(true);
    });
  });
});
