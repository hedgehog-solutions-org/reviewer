import { fireEvent } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { describe, expect, it } from 'vitest';
import type { BookEntry } from '@typings/book';
import { DetailsProvider } from '@contexts/details';
import { EditingProvider } from '@contexts/editing';
import { FindProvider } from '@contexts/find';
import { IssuesProvider } from '@contexts/issues';
import { LettersProvider } from '@contexts/letters';
import { SyncProvider } from '@contexts/sync';
import ModKey from '@platform/mod-key';
import Panel from '@pages/review/components/panel';
import { reviewingAppState } from '../../../../support/app-state';
import { entry, onePart, payload } from '../../../../support/books';
import { registers } from '../../../../support/registers';
import fakeHttp, { type Route, ok } from '../../../../support/fake-http';
import renderApp from '../../../../support/render-app';
import { ReviewProbe, ReviewProviders } from '../../../../support/review-probe';
import { getElement } from '../../../../support/elements';
import { findProbeReading } from '../../../../support/probe-reading';
import tipOf from '../../../../support/tips';
import { t, tc } from '../../../../support/words';

const WithIssues = ({ children }: { children: ComponentChildren }) => (
  <EditingProvider>
    <SyncProvider>
      <DetailsProvider>
        <IssuesProvider>
          <FindProvider><LettersProvider>{children}</LettersProvider></FindProvider>
        </IssuesProvider>
      </DetailsProvider>
    </SyncProvider>
  </EditingProvider>
);

const BOOKS = [
  entry('a', { title: 'Births', issues: 2 }),
  entry('b', { title: 'Deaths', error: true }),
  entry('c', { title: 'Marriages' }),
];

const ALL_DONE = ['r1', 'r2', 'r3'];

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

const count = () => getElement('.panel__count');
const previous = () => getElement('.panel__button--prev-issue');
const next = () => getElement('.panel__button--next-issue');
const dismiss = () => getElement('.panel__button--dismiss');
const keys = (key: string) => ({ keys: ModKey.label(key) });

describe('<Panel>', () => {
  describe('the progress', () => {
    it('says how many records of the open book are done', async () => {
      await mount();
      const progress = getElement('.panel__progress');
      expect(tipOf(progress)).toBe(t('progressTitle'));
      expect(progress.textContent).toBe(t('progress', { done: '0', total: '3' }));
      expect(progress).not.toHaveClass('panel__progress--complete');
    });

    it('a book with every record done is shown complete', async () => {
      await mount(BOOKS, { 'GET /api/books/a': ok(payload(registers(), { done: ALL_DONE })) });
      const progress = getElement('.panel__progress');
      expect(progress.textContent).toBe(t('progress', { done: '3', total: '3' }));
      expect(progress).toHaveClass('panel__progress--complete');
    });

    it('the ring is drawn as far as the records are done', async () => {
      await mount(BOOKS, { 'GET /api/books/a': ok(payload(registers(), { done: ['r1'] })) });
      const [drawn, whole] = getElement('.panel__ring-arc').style.strokeDasharray.split(' ').map(Number);
      expect(drawn).toBeCloseTo((whole ?? 0) / 3);
    });

    it('no progress is shown, and the table of letters waits, while no book is open', async () => {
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
      expect(getElement('.panel__button--letters')).toBeDisabled();
    });
  });

  describe('the issue buttons', () => {
    it('says how many issues the open book holds now, and is muted when it holds none', async () => {
      await mount();
      expect(count().textContent).toBe(`3 ${tc(3, 'issue')}`);
      expect(count()).not.toHaveClass('panel__count--none');
    });

    it('a book with no issue says none, muted', async () => {
      await mount(BOOKS, { 'GET /api/books/a': ok(payload()) });
      expect(count().textContent).toBe(`0 ${tc(0, 'issue')}`);
      expect(count()).toHaveClass('panel__count--none');
    });

    it('previous and next issue, drawn as arrows and named by their tips, keys and all, can be pressed when a book of the folder has issues', async () => {
      await mount();
      expect(previous()).toBeEnabled();
      expect(next()).toBeEnabled();
      expect(tipOf(previous())).toBe(t('issuePrev'));
      expect(previous()).toHaveAccessibleName(t('issuePrev'));
      expect(previous().textContent).toBe('');
      expect(tipOf(next())).toBe(t('issueNext'));
      expect(next()).toHaveAccessibleName(t('issueNext'));
      expect(next().textContent).toBe('');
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
      expect(getElement('.panel__button--letters')).toBeEnabled();
      expect(fireEvent.mouseDown(getElement('.panel__button--letters'))).toBe(false);
      expect(fireEvent.mouseDown(next())).toBe(false);
      expect(fireEvent.mouseDown(count())).toBe(true);
    });
  });
});
