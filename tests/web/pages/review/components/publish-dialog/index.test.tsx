import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { useNotice } from '@contexts/notice';
import { useReview } from '@contexts/review';
import { RefusalCode } from '@domain/sync';
import DetailsDialog from '@pages/review/components/details-dialog';
import PublishDialog from '@pages/review/components/publish-dialog';
import deferred from '../../../../support/deferred';
import {
  allElements, findElement, getElement, queryElement,
} from '../../../../support/elements';
import { type Route, ok } from '../../../../support/fake-http';
import {
  ADOPT, DUPLICATES, FIRST, PUBLISH, PUBLISHED, SECOND, candidate, mountPublish, passDetails,
  refused, sent, startPublishing,
} from '../../../../support/mount-publish';
import { t } from '../../../../support/words';

const UNKNOWN = refused(RefusalCode.PublicationUnknown, 'x', {
  address: FIRST.address, listed: true, books: [candidate('c1'), candidate('c2')],
});

const UNLISTED_ADDRESS = 'https://gone.example.org';

const UNLISTED = refused(RefusalCode.PublicationUnknown, 'x', {
  address: UNLISTED_ADDRESS, listed: false,
});

const FIRST_LABEL = t('repositoryLabelBuiltIn', { name: FIRST.name });
const ASKED_ABOUT_FIRST = t('publishUnknown', { repository: FIRST_LABEL });
const ASKED_ABOUT_UNLISTED = t('publishUnknownUnlisted', { repository: UNLISTED_ADDRESS });
const PROBLEMS = ['no title', 'no year'];

const StateProbe = () => {
  const { locked } = useReview();
  const { notice } = useNotice();

  return (
    <>
      <p className="probe__locked" hidden={!locked} />
      <p className="probe__notice" hidden={notice === null} />
    </>
  );
};

const mount = (routes: Readonly<Record<string, Route>> = {}, repositories = [FIRST]) => (
  mountPublish(
    <>
      <PublishDialog />
      <DetailsDialog />
      <StateProbe />
    </>,
    { routes, repositories },
  )
);

const box = () => getElement('.dialog.publish');
const go = () => getElement('.publish__go', box());
const cancel = () => getElement('.publish__cancel', box());
const question = () => getElement('.publish__question', box());

const opened = async (routes: Readonly<Record<string, Route>> = {}, repositories = [FIRST]) => {
  const mounted = await mount(routes, repositories);
  await passDetails();
  await findElement('.dialog.publish');

  return mounted;
};

const confirming = async (routes: Readonly<Record<string, Route>> = {}) => {
  const mounted = await opened(routes);
  await waitFor(() => expect(go()).toHaveFocus());

  return mounted;
};

const askedAbout = async (answer: RawAnswer, said: string) => {
  const mounted = await confirming({ [PUBLISH]: answer });
  fireEvent.click(go());
  await waitFor(() => expect(question().textContent).toBe(said));

  return mounted;
};

const gone = () => waitFor(() => {
  expect(queryElement('.dialog.publish')).toBeNull();
  expect(getElement('.probe__locked')).not.toBeVisible();
});

describe('<PublishDialog>', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows nothing while the details are being checked, then asks to publish to the repository', async () => {
    await mount();
    await startPublishing();
    expect(queryElement('.dialog.publish')).toBeNull();
    fireEvent.click(getElement('.publish-probe__continue'));
    await act(async () => {});
    await findElement('.dialog.publish');
    await waitFor(() => expect(go()).toHaveFocus());
    expect(box()).toHaveAccessibleName(t('publishDialogTitle'));
    expect(getElement('.dialog__box', box())).toHaveClass('publish__box');
    expect(question().textContent).toBe(t('publishConfirm', { repository: FIRST.name }));
  });

  describe('choosing the repository', () => {
    it('lists the repositories by their labels, the first chosen and focused, the button reading Next, and Next goes on with the repository picked', async () => {
      await opened({}, [FIRST, SECOND]);
      const [first, second] = allElements<HTMLInputElement>('.publish__radio', box());
      await waitFor(() => expect(first).toHaveFocus());
      expect(first).toBeChecked();
      expect(second).not.toBeChecked();
      expect(first).toHaveAccessibleName(`${FIRST.name} ${FIRST.address}`);
      expect(second).toHaveAccessibleName(`${SECOND.name} ${SECOND.address}`);

      expect(allElements('strong.publish__repository-name', box()).map((each) => each.textContent))
        .toEqual([FIRST.name, SECOND.name]);

      expect(getElement('.dialog__reason', box()).textContent).toBe(t('publishChoose'));
      expect(go().textContent).toBe(t('publishNext'));
      expect(go()).toHaveAccessibleName(t('publishNext'));
      expect(cancel()).toHaveAccessibleName(t('cancel'));
      expect(go()).toHaveClass('dialog__button', 'dialog__button--primary');
      fireEvent.click(second!);
      fireEvent.click(go());

      await waitFor(() => expect(question().textContent).toBe(
        t('publishConfirm', { repository: SECOND.name }),
      ));

      expect(getElement('strong.publish__named', question()).textContent).toBe(SECOND.name);
      expect(queryElement('.publish__radio', box())).toBeNull();
    });
  });

  describe('waiting', () => {
    it('while it looks, it says so, busy: Cancel is disabled and no Publish button is offered', async () => {
      const looked = deferred<RawAnswer>();
      await opened({ [DUPLICATES()]: () => looked.promise });
      expect(box()).toHaveClass('publish--busy');
      expect(box()).toHaveAttribute('aria-busy', 'true');
      expect(question().textContent).toBe(t('publishChecking', { repository: FIRST.name }));
      expect(getElement('.spinner', question())).toHaveAttribute('aria-hidden', 'true');
      expect(cancel()).toBeDisabled();
      expect(go()).not.toBeVisible();
      await act(async () => looked.resolve(ok({ books: [] })));
      await waitFor(() => expect(go()).toHaveFocus());
      expect(box()).not.toHaveClass('publish--busy');
      expect(box()).toHaveAttribute('aria-busy', 'false');
      expect(queryElement('.spinner', box())).toBeNull();
    });

    it('while it publishes, the button reads Publishing… and no button can be pressed, nor Escape closes it', async () => {
      const answer = deferred<RawAnswer>();
      await confirming({ [PUBLISH]: () => answer.promise });
      fireEvent.click(go());
      await waitFor(() => expect(go().textContent).toBe(t('publishing')));
      expect(go()).toBeDisabled();
      expect(getElement('.spinner', go())).toHaveAttribute('aria-hidden', 'true');
      expect(allElements('.spinner', box())).toHaveLength(1);
      expect(cancel()).toBeDisabled();
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(box()).toBeInTheDocument();
      await act(async () => answer.resolve(PUBLISHED));
      await waitFor(() => expect(queryElement('.dialog.publish')).toBeNull());
    });
  });

  describe('the books of the same archive file', () => {
    it('are drawn as book summaries that cannot be taken, the button reading Publish mine anyway', async () => {
      await opened({ [DUPLICATES()]: ok({ books: [candidate('c1')] }) });
      await waitFor(() => expect(go()).toHaveFocus());
      expect(go().textContent).toBe(t('publishAnyway'));
      const item = getElement('.publish__books .publish__book', box());
      expect(getElement('.book-summary__title', item).textContent).toBe(candidate('c1').title);
      expect(queryElement('.publish__adopt', box())).toBeNull();
    });
  });

  describe('an earlier attempt', () => {
    it('offers each candidate as This is my book and None of these has the focus instead of Publish, and This is my book links the book to that candidate', async () => {
      const { http } = await askedAbout(UNKNOWN, ASKED_ABOUT_FIRST);
      const adopt = allElements('.publish__adopt', box());
      expect(adopt).toHaveLength(2);
      expect(adopt[0]!.textContent).toBe(t('publishAdopt'));
      const again = getElement('.publish__again', box());
      await waitFor(() => expect(again).toHaveFocus());
      expect(again.textContent).toBe(t('publishAgain'));
      expect(go()).not.toBeVisible();
      fireEvent.click(adopt[1]!);
      await waitFor(() => expect(sent(http, ADOPT)).toEqual([{ repository: FIRST.address, book: 'c2' }]));
    });

    it('to a repository no longer listed: Publish anyway has the focus', async () => {
      await askedAbout(UNLISTED, ASKED_ABOUT_UNLISTED);
      await waitFor(() => expect(go()).toHaveFocus());
      expect(go().textContent).toBe(t('publishForce'));
      expect(getElement('.publish__again', box())).not.toBeVisible();
    });
  });

  describe('a refusal', () => {
    it('is said in the dialog, with the validator’s problems listed', async () => {
      await confirming({ [PUBLISH]: refused('invalid', 'x', { problems: PROBLEMS }) });
      expect(getElement('.publish__error', box())).not.toBeVisible();
      expect(getElement('.publish__problems', box())).not.toBeVisible();
      fireEvent.click(go());
      await waitFor(() => expect(getElement('.publish__error', box())).toBeVisible());
      expect(getElement('.publish__error', box()).textContent).toBe(t('publishProblems'));
      const problems = allElements('.publish__problems .publish__problem', box());
      expect(problems.map((each) => each.textContent)).toEqual(PROBLEMS);
    });
  });

  describe('closing', () => {
    it('Cancel closes it and gives the focus back to where it was before publishing', async () => {
      await mount();
      const start = getElement('.publish-probe__start');
      start.focus();
      await passDetails();
      await waitFor(() => expect(go()).toHaveFocus());
      fireEvent.click(cancel());
      expect(queryElement('.dialog.publish')).toBeNull();
      expect(start).toHaveFocus();
      await gone();
    });

    it('Escape closes it', async () => {
      await confirming();
      fireEvent.keyDown(go(), { key: 'Escape' });
      expect(queryElement('.dialog.publish')).toBeNull();
      await gone();
    });
  });

  describe('leaving the page', () => {
    const leave = () => act(() => dialogStack.cancelAll());

    const left = async () => {
      expect(allElements('.dialog')).toEqual([]);
      await gone();
      expect(getElement('.probe__notice')).not.toBeVisible();
    };

    it('while the details are checked ends the publishing and leaves nothing open', async () => {
      const { http } = await mount();
      await startPublishing();
      await findElement('.dialog.details');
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
      fireEvent.click(go());
      await waitFor(() => expect(go().textContent).toBe(t('publishing')));
      await leave();
      await left();
      await act(async () => answer.resolve(UNKNOWN));
      expect(allElements('.dialog')).toEqual([]);
    });

    it('while signing in over it ends the publishing and leaves nothing open', async () => {
      const { http } = await confirming({ [PUBLISH]: refused(RefusalCode.SignInNeeded, 'Sign in.') });
      fireEvent.click(go());
      await findElement('.dialog.sign-in');
      await leave();
      await left();
      expect(sent(http, PUBLISH)).toHaveLength(1);
    });
  });
});
