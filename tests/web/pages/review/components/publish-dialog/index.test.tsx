import {
  act, fireEvent, screen, waitFor, within,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { RefusalCode } from '@domain/sync';
import DetailsDialog from '@pages/review/components/details-dialog';
import PublishDialog from '@pages/review/components/publish-dialog';
import deferred from '../../../../support/deferred';
import { type Route, ok } from '../../../../support/fake-http';
import {
  ADOPT, DUPLICATES, FIRST, PUBLISH, PUBLISHED, SECOND, candidate, mountPublish, passDetails,
  refused, sent, startPublishing,
} from '../../../../support/mount-publish';

const UNKNOWN = refused(RefusalCode.PublicationUnknown, 'x', {
  address: FIRST.address, listed: true, books: [candidate('c1'), candidate('c2')],
});

const UNLISTED = refused(RefusalCode.PublicationUnknown, 'x', {
  address: 'https://gone.example.org', listed: false,
});

const mount = (routes: Readonly<Record<string, Route>> = {}, repositories = [FIRST]) => (
  mountPublish(
    <>
      <PublishDialog />
      <DetailsDialog />
    </>,
    { routes, repositories },
  )
);

const box = () => screen.getByRole('dialog', { name: 'Publish this book' });
const button = (name: string) => within(box()).getByRole('button', { name });
const shown = (name: string) => within(box()).queryByRole('button', { name });

const opened = async (routes: Readonly<Record<string, Route>> = {}, repositories = [FIRST]) => {
  const mounted = await mount(routes, repositories);
  await passDetails();
  await screen.findByRole('dialog', { name: 'Publish this book' });

  return mounted;
};

const confirming = async (routes: Readonly<Record<string, Route>> = {}) => {
  const mounted = await opened(routes);
  await waitFor(() => expect(button('Publish')).toHaveFocus());

  return mounted;
};

const askedAbout = async (answer: RawAnswer) => {
  const mounted = await confirming({ [PUBLISH]: answer });
  fireEvent.click(button('Publish'));

  await waitFor(() => expect(box().querySelector('.publish__question'))
    .toHaveTextContent(/An earlier attempt/));

  return mounted;
};

describe('the publish dialog', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is named Publish this book and drawn with the page’s styles', async () => {
    await confirming();
    expect(box()).toHaveClass('dialog', 'publish');
    expect(box().querySelector('.dialog__box')).toHaveClass('publish__box');
    expect(box().querySelector('.publish__question')).toHaveTextContent(/^Publish this book to Example Repository\?/);
  });

  it('shows nothing while the details are being checked', async () => {
    await mount();
    await startPublishing();
    expect(screen.queryByRole('dialog', { name: 'Publish this book' })).toBeNull();
  });

  describe('choosing the repository', () => {
    it('lists the repositories by their labels, the first chosen and focused, the button reading Next', async () => {
      await opened({}, [FIRST, SECOND]);
      const first = within(box()).getByRole('radio', { name: 'Example Repository (built-in)' });
      await waitFor(() => expect(first).toHaveFocus());
      expect(first).toBeChecked();
      expect(within(box()).getByRole('radio', { name: 'Other — https://other.example.org' })).not.toBeChecked();
      expect(within(box()).getByText('Which repository should it go to?')).toHaveClass('dialog__reason');
      expect(button('Next')).toHaveClass('dialog__button', 'dialog__button--primary', 'publish__go');
    });

    it('Next goes on with the repository picked', async () => {
      await opened({}, [FIRST, SECOND]);
      fireEvent.click(within(box()).getByRole('radio', { name: 'Other — https://other.example.org' }));
      fireEvent.click(button('Next'));

      await waitFor(() => expect(box().querySelector('.publish__question'))
        .toHaveTextContent(/^Publish this book to Other\?/));

      expect(within(box()).queryByRole('radio')).toBeNull();
    });
  });

  describe('waiting', () => {
    it('while it looks, it says so, busy: Cancel is disabled and no Publish button is offered', async () => {
      const looked = deferred<RawAnswer>();
      await opened({ [DUPLICATES()]: () => looked.promise });
      expect(box()).toHaveClass('publish--busy');
      expect(box()).toHaveAttribute('aria-busy', 'true');
      expect(box().querySelector('.publish__question')).toHaveTextContent('Looking for this archive file in Example Repository…');
      expect(box().querySelector('.publish__question .spinner')).toHaveAttribute('aria-hidden', 'true');
      expect(button('Cancel')).toBeDisabled();
      expect(shown('Publish')).toBeNull();
      await act(async () => looked.resolve(ok({ books: [] })));
      await waitFor(() => expect(button('Publish')).toHaveFocus());
      expect(box()).not.toHaveClass('publish--busy');
      expect(box()).toHaveAttribute('aria-busy', 'false');
      expect(box().querySelector('.spinner')).toBeNull();
    });

    it('while it publishes, the button reads Publishing… and no button can be pressed', async () => {
      const answer = deferred<RawAnswer>();
      await confirming({ [PUBLISH]: () => answer.promise });
      fireEvent.click(button('Publish'));
      const publishing = await within(box()).findByRole('button', { name: 'Publishing…' });
      expect(publishing).toBeDisabled();
      expect(publishing.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
      expect(box().querySelectorAll('.spinner')).toHaveLength(1);
      expect(button('Cancel')).toBeDisabled();
      await act(async () => answer.resolve(PUBLISHED));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });

    it('Escape while it waits does nothing', async () => {
      const answer = deferred<RawAnswer>();
      await confirming({ [PUBLISH]: () => answer.promise });
      fireEvent.click(button('Publish'));
      await within(box()).findByRole('button', { name: 'Publishing…' });
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(box()).toBeInTheDocument();
      await act(async () => answer.resolve(PUBLISHED));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    });
  });

  describe('the books of the same archive file', () => {
    it('are drawn as book summaries that cannot be taken, the button reading Publish mine anyway', async () => {
      await opened({ [DUPLICATES()]: ok({ books: [candidate('c1')] }) });
      await waitFor(() => expect(button('Publish mine anyway')).toHaveFocus());
      const item = box().querySelector('.publish__books .publish__book');
      expect(item?.querySelector('.book-summary__title')).toHaveTextContent('Book c1');
      expect(shown('This is my book')).toBeNull();
    });
  });

  describe('an earlier attempt', () => {
    it('offers each candidate as This is my book, and None of these has the focus instead of Publish', async () => {
      await askedAbout(UNKNOWN);
      expect(within(box()).getAllByRole('button', { name: 'This is my book' })).toHaveLength(2);
      await waitFor(() => expect(button('None of these: publish again')).toHaveFocus());
      expect(button('None of these: publish again')).toHaveClass('publish__again');
      expect(shown('Publish')).toBeNull();
    });

    it('This is my book links the book to that candidate', async () => {
      const { http } = await askedAbout(UNKNOWN);
      fireEvent.click(within(box()).getAllByRole('button', { name: 'This is my book' })[1]!);
      await waitFor(() => expect(sent(http, ADOPT)).toEqual([{ repository: FIRST.address, book: 'c2' }]));
    });

    it('to a repository no longer listed: Publish anyway has the focus', async () => {
      await askedAbout(UNLISTED);
      await waitFor(() => expect(button('Publish anyway')).toHaveFocus());
      expect(shown('None of these: publish again')).toBeNull();
    });
  });

  describe('a refusal', () => {
    it('is said in the dialog, with the validator’s problems listed', async () => {
      await confirming({ [PUBLISH]: refused('invalid', 'x', { problems: ['no title', 'no year'] }) });
      fireEvent.click(button('Publish'));
      await waitFor(() => expect(box().querySelector('.publish__error')).toBeVisible());
      expect(box().querySelector('.publish__error')).toHaveTextContent('The book does not pass the validator');
      const problems = [...box().querySelectorAll('.publish__problems .publish__problem')];
      expect(problems.map((each) => each.textContent)).toEqual(['no title', 'no year']);
    });

    it('none shown, the error and the problems are hidden', async () => {
      await confirming();
      expect(box().querySelector('.publish__error')).not.toBeVisible();
      expect(box().querySelector('.publish__problems')).not.toBeVisible();
    });
  });

  describe('closing', () => {
    it('Cancel closes it and gives the focus back to where it was before publishing', async () => {
      await mount();
      const start = screen.getByRole('button', { name: 'start publishing' });
      start.focus();
      await passDetails();
      await waitFor(() => expect(button('Publish')).toHaveFocus());
      fireEvent.click(button('Cancel'));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(start).toHaveFocus();
      expect(await screen.findByText('locked: no')).toBeInTheDocument();
    });

    it('Escape closes it', async () => {
      await confirming();
      fireEvent.keyDown(button('Publish'), { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(await screen.findByText('locked: no')).toBeInTheDocument();
    });
  });

  describe('leaving the page', () => {
    const leave = () => act(() => dialogStack.cancelAll());

    const left = async () => {
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(await screen.findByText('locked: no')).toBeInTheDocument();
      expect(screen.getByText('notice: -')).toBeInTheDocument();
    };

    it('while the details are checked ends the publishing and leaves nothing open', async () => {
      const { http } = await mount();
      await startPublishing();
      await screen.findByRole('dialog', { name: 'Check the book’s details before publishing' });
      await leave();
      await left();
      expect(sent(http, DUPLICATES())).toEqual([]);
    });

    it('while the publish dialog asks ends the publishing and leaves nothing open', async () => {
      await confirming();
      await leave();
      await left();
    });

    it('while it waits ends the publishing, and the answer that comes later shows nothing', async () => {
      const answer = deferred<RawAnswer>();
      await confirming({ [PUBLISH]: () => answer.promise });
      fireEvent.click(button('Publish'));
      await within(box()).findByRole('button', { name: 'Publishing…' });
      await leave();
      await left();
      await act(async () => answer.resolve(UNKNOWN));
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('while signing in over it ends the publishing and leaves nothing open', async () => {
      const { http } = await confirming({ [PUBLISH]: refused(RefusalCode.SignInNeeded, 'Sign in.') });
      fireEvent.click(button('Publish'));
      await screen.findByRole('dialog', { name: 'Sign in' });
      await leave();
      await left();
      expect(sent(http, PUBLISH)).toHaveLength(1);
    });
  });
});
