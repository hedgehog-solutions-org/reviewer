import { fireEvent, waitFor } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { describe, expect, it } from 'vitest';
import type { BookEntry } from '@typings/book';
import { DetailsProvider } from '@contexts/details';
import { EditingProvider } from '@contexts/editing';
import { FindProvider } from '@contexts/find';
import { IssuesProvider } from '@contexts/issues';
import { SyncProvider } from '@contexts/sync';
import ModKey from '@platform/mod-key';
import Panel from '@pages/review/components/panel';
import { reviewingAppState } from '../../../../support/app-state';
import { entry, onePart, payload } from '../../../../support/books';
import { registers } from '../../../../support/registers';
import fakeHttp, { type Route, ok } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import { ReviewProbe, ReviewProviders, press } from '../../../../support/review-probe';
import { allElements, getElement } from '../../../../support/elements';
import { findProbeReading } from '../../../../support/probe-reading';
import tipOf from '../../../../support/tips';
import { t, tc } from '../../../../support/words';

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

const OPEN_TITLE = 'Births 1946';
const REFUSAL = 'Broken.';

const optionText = (name: string, title: string, done: number, issues: number) => (
  t('bookOption', {
    name, title, done, records: 3, issues: `${issues} ${tc(issues, 'issue')}`,
  })
);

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
  await findProbeReading('book', 'a at 0');

  return { http, ...rendered };
};

const list = () => getElement<HTMLSelectElement>('.panel__books');
const options = () => allElements<HTMLOptionElement>('option', list());
const previous = () => getElement('.panel__button--prev-issue');
const next = () => getElement('.panel__button--next-issue');
const dismiss = () => getElement('.panel__button--dismiss');
const MARRIAGES = '2';
const keys = (key: string) => ({ keys: ModKey.label(key) });

describe('<Panel>', () => {
  describe('the list of books', () => {
    it('names each book of the folder, the open one chosen and counted by the issues its values hold now, one that cannot be read not to be chosen', async () => {
      await mount();

      expect(options().map((option) => option.textContent)).toEqual([
        optionText('a', OPEN_TITLE, 0, 3),
        t('bookUnreadable', { name: 'b' }),
        optionText('c', 'Marriages', 0, 0),
      ]);

      expect(list()).toHaveAccessibleName(t('book'));
      expect(list().value).toBe('0');
      expect(options()[1]).toBeDisabled();
      expect(options()[0]).toBeEnabled();
    });

    it('choosing a book in the list opens it', async () => {
      const { user } = await mount();
      await user.selectOptions(list(), MARRIAGES);
      await findProbeReading('book', 'c at 2');
      expect(list().value).toBe(MARRIAGES);
    });

    it('a book chosen that does not open leaves the list on the open book', async () => {
      const refused = { status: 422, payload: { error: REFUSAL } };
      const { user } = await mount(BOOKS, { 'GET /api/books/c': refused });
      await user.selectOptions(list(), MARRIAGES);
      await findProbeReading('notice', `${t('cannotOpen', { name: 'c', reason: REFUSAL })} (error)`);
      await waitFor(() => expect(list().value).toBe('0'));
    });

    it('the list waits while an action holds the transcript', async () => {
      await mount();
      press('lock');
      await waitFor(() => expect(list()).toBeDisabled());
    });
  });

  describe('the progress', () => {
    it('says how many records of the open book are done, and shows a book with every record done complete', async () => {
      const { user } = await mount();
      const progress = getElement('.panel__progress');
      expect(tipOf(progress)).toBe(t('progressTitle'));
      expect(progress.textContent).toBe(t('progress', { done: '0', total: '3' }));
      expect(progress).not.toHaveClass('panel__progress--complete');
      await user.selectOptions(list(), MARRIAGES);
      await findProbeReading('book', 'c at 2');
      expect(tipOf(progress)).toBe(t('progressTitle'));
      expect(progress.textContent).toBe(t('progress', { done: '2', total: '2' }));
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

      renderApp(ui, { http, state: reviewingAppState() });
      await findProbeReading('listed', 'yes');
      expect(getElement('.panel__progress')).not.toBeVisible();
    });
  });

  describe('the issue buttons', () => {
    it('previous and next issue, glyphs named by their tips, keys and all, can be pressed when a book of the folder has issues', async () => {
      await mount();
      expect(previous()).toBeEnabled();
      expect(next()).toBeEnabled();
      expect(tipOf(previous())).toBe(t('issuePrev'));
      expect(previous()).toHaveAccessibleName(t('issuePrev'));
      expect(previous()).toHaveTextContent('▲');
      expect(tipOf(next())).toBe(t('issueNext'));
      expect(next()).toHaveAccessibleName(t('issueNext'));
      expect(next()).toHaveTextContent('▼');
    });

    it('previous and next issue wait when no readable book has an issue, the open one counted as it is now', async () => {
      const books = [entry('a', { issues: 2 }), entry('b', { error: true, issues: 4 })];
      await mount(books, { 'GET /api/books/a': ok(payload()) });
      expect(previous()).toBeDisabled();
      expect(next()).toBeDisabled();
    });

    it('dismiss and the marking buttons, saying what each does and its keys, wait while no mark or text is chosen', async () => {
      await mount();
      expect(tipOf(getElement('.panel__button--uncertain'))).toBe(t('markUncertainTitle', keys('U')));
      expect(tipOf(getElement('.panel__button--guess'))).toBe(t('markGuessTitle', keys('G')));
      expect(tipOf(getElement('.panel__button--unreadable'))).toBe(t('markUnreadableTitle', keys('R')));
      expect(tipOf(dismiss())).toBe(t('dismissTitle', keys('D')));
      expect(dismiss()).toHaveAccessibleName(t('dismissTitle', keys('D')));
      expect(getElement('.panel__button--uncertain')).toHaveAccessibleName(t('markUncertainTitle', keys('U')));
      expect(getElement('.panel__button--guess')).toHaveAccessibleName(t('markGuessTitle', keys('G')));
      expect(getElement('.panel__button--unreadable')).toHaveAccessibleName(t('markUnreadableTitle', keys('R')));
      expect(dismiss()).toBeDisabled();
      expect(getElement('.panel__button--uncertain')).toBeDisabled();
      expect(getElement('.panel__button--guess')).toBeDisabled();
      expect(getElement('.panel__button--unreadable')).toBeDisabled();
    });

    it('next issue selects the record of the next issue, and dismiss can act on its mark', async () => {
      const { user } = await mount();
      await user.click(next());
      await user.click(next());
      await findProbeReading('record', 'r2');
      expect(tipOf(dismiss())).toBe(t('dismissTitle', keys('D')));
      expect(dismiss()).toBeEnabled();
    });

    it('previous issue from before the first goes round to the last issue', async () => {
      const { user } = await mount();
      await user.click(previous());
      await findProbeReading('record', 'r3');
    });

    it('the dismiss button on an [unreadable] says to type over it and waits', async () => {
      const { user } = await mount();
      await user.click(previous());
      await findProbeReading('record', 'r3');
      expect(tipOf(dismiss())).toBe(t('dismissUnreadable'));
      expect(dismiss()).toBeDisabled();
    });

    it('pressing a panel button leaves the focus and the selection where they were', async () => {
      await mount();
      expect(fireEvent.mouseDown(next())).toBe(false);
      expect(fireEvent.mouseDown(list())).toBe(true);
    });
  });
});
