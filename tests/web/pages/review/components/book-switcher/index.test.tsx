import { waitFor } from '@testing-library/preact';
import {
  beforeEach, describe, expect, it, vi,
} from 'vitest';
import { EditingProvider } from '@contexts/editing';
import { FindProvider } from '@contexts/find';
import { IssuesProvider } from '@contexts/issues';
import { SyncProvider } from '@contexts/sync';
import BookSwitcher from '@pages/review/components/book-switcher';
import { reviewingAppState } from '../../../../support/app-state';
import { entry, payload } from '../../../../support/books';
import { allElements, getElement, queryElement } from '../../../../support/elements';
import fakeHttp, { type Route, ok } from '../../../../support/fake-http';
import { findProbeReading } from '../../../../support/probe-reading';
import { BOOK_A_OPEN } from '../../../../support/mount-review';
import { registers } from '../../../../support/registers';
import renderApp from '../../../../support/render-app';
import { ReviewProbe, ReviewProviders, press } from '../../../../support/review-probe';
import tipOf from '../../../../support/tips';
import { t, tc } from '../../../../support/words';

const OPEN = 'a';
const UNTITLED = 'd';
const REFUSED = 'Deaths';

const BOOKS = [
  entry(OPEN, {
    title: 'Births', issues: 2, repository: { address: 'https://x', revision: 1 },
  }),
  entry('b', { title: REFUSED, error: true }),
  entry('c', { title: 'Marriages' }),
  entry(UNTITLED, { title: '', issues: 5 }),
];

const OPEN_TITLE = 'Births 1946';
// WHY: the open book is counted by the issues its values hold now, not by what the list said.
const OPEN_ISSUES = '3';
const REFUSAL = 'Broken.';

const mount = async (more: Record<string, Route> = {}) => {
  const http = fakeHttp({
    'GET /api/books': ok(BOOKS),
    'GET /api/books/a': ok(payload(registers(), { done: ['r1'] })),
    'GET /api/books/c': ok(payload(registers())),
    ...more,
  });

  const ui = (
    <ReviewProviders>
      <EditingProvider>
        <SyncProvider>
          <IssuesProvider>
            <FindProvider><BookSwitcher /></FindProvider>
          </IssuesProvider>
        </SyncProvider>
      </EditingProvider>
      <ReviewProbe />
    </ReviewProviders>
  );

  const rendered = renderApp(ui, { http, state: reviewingAppState() });
  await findProbeReading('book', 'a at 0');

  return { http, ...rendered };
};

const button = () => getElement('.book-switcher__button');
const menu = () => getElement('.book-switcher__menu');
const items = () => allElements('.book-switcher__item', menu());
const gone = () => waitFor(() => expect(queryElement('.book-switcher__menu')).toBeNull());

const opened = async () => {
  const mounted = await mount();
  await mounted.user.click(button());
  menu();

  return mounted;
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});

describe('<BookSwitcher>', () => {
  it('names the open book by its title, and says what it opens', async () => {
    await mount();
    expect(getElement('.book-switcher__title').textContent).toBe(OPEN_TITLE);
    expect(button()).toHaveAttribute('aria-haspopup', 'menu');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(tipOf(button())).toBe(OPEN_TITLE);
    expect(queryElement('.book-switcher__menu')).toBeNull();
  });

  it('pressing it opens the list of the books of the folder, with the focus on the open one', async () => {
    await opened();
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    expect(menu()).toHaveAttribute('role', 'menu');
    expect(menu()).toHaveAccessibleName(t('book'));
    expect(items()).toHaveLength(BOOKS.length);
    expect(items()[0]).toHaveFocus();
  });

  it('each book is one choice of a set, the open one ticked, named in full', async () => {
    await opened();

    expect(items().map((item) => item.getAttribute('role')))
      .toEqual(BOOKS.map(() => 'menuitemradio'));

    expect(items().map((item) => item.getAttribute('aria-checked')))
      .toEqual(['true', 'false', 'false', 'false']);

    const plural = (count: number) => `${count} ${tc(count, 'issue')}`;

    const label = (name: string, title: string, done: number, issues: number) => t('bookOption', {
      name, title, done, records: 3, issues: plural(issues),
    });

    expect(items()[0]).toHaveAccessibleName(`⇅ ${label(OPEN, OPEN_TITLE, 1, 3)}`);
    expect(items()[1]).toHaveAccessibleName(t('bookRefused', { name: 'b', reason: t('bookUnreadable') }));
    expect(items()[2]).toHaveAccessibleName(label('c', 'Marriages', 0, 0));
  });

  it('a book says its title, its folder, how far it is and how many issues it holds', async () => {
    await opened();
    const [open, , plain, untitled] = items();
    const part = (item: HTMLElement | undefined, name: string) => getElement(`.book-switcher__${name}`, item);
    expect(part(open, 'name').textContent).toBe(OPEN_TITLE);
    expect(part(open, 'note').textContent).toBe(OPEN);
    expect(part(open, 'stat').textContent).toBe(t('progress', { done: '1', total: '3' }));
    expect(part(open, 'issues').textContent).toBe(OPEN_ISSUES);
    expect(queryElement('.book-switcher__issues', plain)).toBeNull();
    expect(part(untitled, 'name').textContent).toBe(UNTITLED);
    expect(part(untitled, 'issues').textContent).toBe('5');
  });

  it('a book that cannot be opened says why in place of its progress, and cannot be chosen', async () => {
    const { user } = await opened();
    const [, refused] = items();
    expect(getElement('.book-switcher__name', refused).textContent).toBe(REFUSED);
    expect(getElement('.book-switcher__note--bad', refused).textContent).toBe(t('bookUnreadable'));
    expect(queryElement('.book-switcher__stat', refused)).toBeNull();
    expect(queryElement('.book-switcher__issues', refused)).toBeNull();
    expect(refused).toHaveAttribute('aria-disabled', 'true');
    await user.click(refused as HTMLElement);
    expect(menu()).toBeInTheDocument();
    expect(getElement('.review-probe__book').textContent).toBe(BOOK_A_OPEN);
  });

  it('choosing a book opens it, closes the list and gives the focus back to the button', async () => {
    const { user } = await opened();
    await user.click(items()[2] as HTMLElement);
    await findProbeReading('book', 'c at 2');
    await gone();
    expect(button()).toHaveFocus();
    expect(getElement('.book-switcher__title').textContent).toBe(OPEN_TITLE);
  });

  it('choosing the book that is open only closes the list', async () => {
    const { http, user } = await opened();
    const opens = () => http.calls.filter((call) => call.method === 'GET' && call.path === '/api/books/a');
    const before = opens().length;
    await user.click(items()[0] as HTMLElement);
    await gone();
    expect(opens()).toHaveLength(before);
  });

  it('a book chosen that does not open stays out: the button still names the open book', async () => {
    const refused = { status: 422, payload: { error: REFUSAL } };
    const { user } = await mount({ 'GET /api/books/c': refused });
    await user.click(button());
    await user.click(items()[2] as HTMLElement);
    await findProbeReading('notice', `${t('cannotOpen', { name: 'c', reason: REFUSAL })} (error)`);
    expect(getElement('.review-probe__book').textContent).toBe(BOOK_A_OPEN);
    expect(getElement('.book-switcher__title').textContent).toBe(OPEN_TITLE);
  });

  it('the arrow keys go from book to book, round, and Enter chooses', async () => {
    const { user } = await opened();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(items()[2]).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(items()[items().length - 1]).toHaveFocus();
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}');
    await findProbeReading('book', 'c at 2');
  });

  it('the keys reach a book that cannot be opened, and Enter there opens nothing', async () => {
    const { user } = await opened();
    await user.keyboard('{ArrowDown}');
    expect(items()[1]).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(menu()).toBeInTheDocument();
    expect(getElement('.review-probe__book').textContent).toBe(BOOK_A_OPEN);
  });

  it('Escape closes the list and gives the focus back to the button', async () => {
    const { user } = await opened();
    await user.keyboard('{Escape}');
    await gone();
    expect(button()).toHaveFocus();
  });

  it('pressing the button again closes the list', async () => {
    const { user } = await opened();
    await user.click(button());
    await gone();
  });

  it('pressing elsewhere closes the list', async () => {
    const { user } = await opened();
    await user.click(document.body);
    await gone();
  });

  it('the button waits while an action holds the transcript, and a list open is closed', async () => {
    await opened();
    press('lock');
    await gone();
    expect(button()).toBeDisabled();
  });
});
