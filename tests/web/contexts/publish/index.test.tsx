import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import {
  afterEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import { RefusalCode } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import { DetailsProvider } from '@contexts/details';
import { SyncProvider, useSync } from '@contexts/sync';
import type { Publisher } from '@typings/sync-context';
import SyncContext from '@contexts/sync/sync-context';
import { PublishProvider, usePublish } from '@contexts/publish';
import { details } from '../../support/book-details';
import deferred from '../../support/deferred';
import { type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import {
  ADOPT, DUPLICATES, FIRST, PUBLISH, PUBLISHED, SECOND, SIGN_IN, SIGN_IN_CODE, candidate,
  mountPublish, passDetails, refused, sent, startPublishing,
} from '../../support/mount-publish';
import { press } from '../../support/review-probe';
import { LOCAL, linked } from '../../support/sync-views';
import flush from '../../support/flush';

const NOT_RESPONDING = 'Reviewer is not responding. Close the app and open it again.';
const SIGN_IN_NEEDED = refused(RefusalCode.SignInNeeded, 'Sign in first.');
const ACCOUNT = ok({ account: { id: 'a1', name: 'Olena', role: 'contributor' } });
const SIGNING_IN = { [SIGN_IN_CODE]: ok({}), [SIGN_IN]: ACCOUNT };
const unknown = (more: object) => refused(RefusalCode.PublicationUnknown, 'Not known.', more);
const UNKNOWN = unknown({ address: FIRST.address, listed: true, books: [candidate('c1')] });

const Act = ({ name, run }: { name: string; run: () => unknown }) => (
  <button
    type="button"
    onClick={() => {
      run();
    }}
  >
    {name}
  </button>
);

const PublishProbe = () => {
  const publish = usePublish();
  const { question } = publish;
  const books = question?.books.map((book) => book.id).join(', ') || '-';

  return (
    <div>
      <p>{`step: ${question?.step ?? '-'}`}</p>
      <p>{`question: ${question?.question || '-'}`}</p>
      <p>{`repositories: ${question?.repositories.map((each) => each.name).join(', ') ?? '-'}`}</p>
      <p>{`chosen: ${question?.choice ?? '-'}`}</p>
      <p>{`books: ${books}${question?.adoptable ? ' (adoptable)' : ''}`}</p>
      <p>{`again: ${question?.again || '-'}`}</p>
      <p>{`error: ${question?.error || '-'}`}</p>
      <p>{`problems: ${question?.problems.join(' | ') || '-'}`}</p>
      <p>{`busy: ${question?.busy ? 'yes' : 'no'}`}</p>
      <Act name="choose Other" run={() => publish.choose(1)} />
      <Act name="go on" run={() => publish.go()} />
      <Act name="publish again" run={() => publish.again()} />
      <Act name="adopt c1" run={() => publish.adopt('c1')} />
      <Act name="cancel publishing" run={() => publish.cancel()} />
    </div>
  );
};

const mount = (routes: Readonly<Record<string, Route>> = {}, repositories = [FIRST]) => (
  mountPublish(<PublishProbe />, { routes, repositories })
);

const count = (http: { calls: readonly { method: string; path: string }[] }, call: string) => (
  http.calls.filter((each) => `${each.method} ${each.path}` === call).length
);

const atStep = async (step: string) => {
  await passDetails();
  await screen.findByText(`step: ${step}`);
};

const signIn = async () => {
  fireEvent.input(await screen.findByLabelText('E-mail address'), { target: { value: 'o@example.org' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send code' }));
  fireEvent.input(await screen.findByLabelText('Code from the e-mail'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
};

const bug = (): RawAnswer => {
  throw new Error('bug');
};

const twice = (first: RawAnswer | Error, then: RawAnswer | Error) => {
  let asked = 0;

  return () => {
    asked += 1;

    return asked === 1 ? first : then;
  };
};

const ended = async () => {
  await screen.findByText('locked: no');
  expect(screen.getByText('step: -')).toBeInTheDocument();
  expect(screen.getByText('notice: -')).toBeInTheDocument();
};

describe('publishing a local book', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('the order of the steps', () => {
    it('publishing first opens the book’s details for publishing, and asks nothing of the repository before they are continued', async () => {
      const { http } = await mount();
      await startPublishing();
      expect(screen.getByText('step: -')).toBeInTheDocument();
      expect(screen.getByText('locked: yes')).toBeInTheDocument();
      expect(count(http, DUPLICATES())).toBe(0);
      expect(count(http, PUBLISH)).toBe(0);
    });

    it('details turned down end the publishing: nothing is sent, nothing is said, the transcript is released', async () => {
      const { http } = await mount();
      await startPublishing();
      press('turn details down');
      await ended();
      expect(count(http, DUPLICATES())).toBe(0);
    });

    it('with one repository it is not asked for: its books of the same archive file are looked for at once', async () => {
      const { http } = await mount();
      await atStep('confirm');
      expect(count(http, DUPLICATES())).toBe(1);
    });

    it('with more than one repository it asks which, the first chosen', async () => {
      const { http } = await mount({}, [FIRST, SECOND]);
      await atStep('choose');
      expect(screen.getByText('repositories: Example Repository, Other')).toBeInTheDocument();
      expect(screen.getByText('chosen: 0')).toBeInTheDocument();
      expect(count(http, DUPLICATES())).toBe(0);
    });

    it('going on with a repository chosen looks for its books of the same archive file', async () => {
      const { http } = await mount({}, [FIRST, SECOND]);
      await atStep('choose');
      press('choose Other');
      await screen.findByText('chosen: 1');
      press('go on');
      await screen.findByText('step: confirm');
      expect(count(http, DUPLICATES(SECOND))).toBe(1);
      expect(count(http, DUPLICATES(FIRST))).toBe(0);
    });

    it('while it looks it says so, busy', async () => {
      const looked = deferred<RawAnswer>();
      await mount({ [DUPLICATES()]: () => looked.promise });
      await atStep('checking');
      expect(screen.getByText('question: Looking for this archive file in Example Repository…')).toBeInTheDocument();
      expect(screen.getByText('busy: yes')).toBeInTheDocument();
      await act(async () => looked.resolve(ok({ books: [] })));
      expect(await screen.findByText('busy: no')).toBeInTheDocument();
    });

    it('no book of the same archive file there: it asks to confirm publishing to that repository', async () => {
      await mount();
      await atStep('confirm');
      expect(screen.getByText(/^question: Publish this book to Example Repository\? Anyone/)).toBeInTheDocument();
      expect(screen.getByText('books: -')).toBeInTheDocument();
    });

    it('books of the same archive file there are shown, and publishing mine anyway is not forced', async () => {
      const { http } = await mount({ [DUPLICATES()]: ok({ books: [candidate('c1')] }) });
      await atStep('duplicates');
      expect(screen.getByText(/^question: This repository already has a transcript/)).toBeInTheDocument();
      expect(screen.getByText('books: c1')).toBeInTheDocument();
      press('go on');

      await waitFor(() => expect(sent(http, PUBLISH)).toEqual([
        { repository: FIRST.address, force: false },
      ]));
    });

    it('the look refused: it asks to confirm, saying why', async () => {
      await mount({ [DUPLICATES()]: { status: 403, payload: { error: 'Read-only.' } } });
      await atStep('confirm');
      expect(screen.getByText('error: Read-only.')).toBeInTheDocument();
    });

    it('a duplicates lookup with no answer asks to confirm and says the app did not answer', async () => {
      await mount({ [DUPLICATES()]: new Error('down') });
      await atStep('confirm');
      expect(screen.getByText(`error: ${NOT_RESPONDING}`)).toBeInTheDocument();
    });
  });

  describe('publishing', () => {
    it('confirming publishes the book asked for to the repository chosen, not forced', async () => {
      const { http } = await mount({ [PUBLISH]: PUBLISHED });
      await atStep('confirm');
      press('go on');

      await waitFor(() => expect(sent(http, PUBLISH)).toEqual([
        { repository: FIRST.address, force: false },
      ]));
    });

    it('a published book ends the publishing with its view: the list and the book are read again and it is said', async () => {
      const { http } = await mount({ [PUBLISH]: PUBLISHED });
      await atStep('confirm');
      press('go on');
      expect(await screen.findByText('notice: Published to Example Repository')).toBeInTheDocument();
      expect(screen.getByText('step: -')).toBeInTheDocument();
      expect(screen.getByText('locked: no')).toBeInTheDocument();
      expect(count(http, 'GET /api/books')).toBe(2);
      expect(count(http, 'GET /api/books/a')).toBe(2);
    });

    it('while it publishes it is busy', async () => {
      const answer = deferred<RawAnswer>();
      await mount({ [PUBLISH]: () => answer.promise });
      await atStep('confirm');
      press('go on');
      expect(await screen.findByText('busy: yes')).toBeInTheDocument();
      await act(async () => answer.resolve(PUBLISHED));
      await screen.findByText('locked: no');
    });

    it('a publish unanswered says the app is not responding, and the dialog stays', async () => {
      await mount({ [PUBLISH]: new Error('down') });
      await atStep('confirm');
      press('go on');
      expect(await screen.findByText(`error: ${NOT_RESPONDING}`)).toBeInTheDocument();
      expect(screen.getByText('step: confirm')).toBeInTheDocument();
      expect(screen.getByText('locked: yes')).toBeInTheDocument();
    });

    it('a publish sent again after no answer is still not forced', async () => {
      const { http } = await mount({ [PUBLISH]: twice(new Error('down'), PUBLISHED) });
      await atStep('confirm');
      press('go on');
      await screen.findByText(`error: ${NOT_RESPONDING}`);
      press('go on');
      await screen.findByText('notice: Published to Example Repository');

      expect(sent(http, PUBLISH)).toEqual([
        { repository: FIRST.address, force: false }, { repository: FIRST.address, force: false },
      ]);
    });

    it('a folder already holding the published book is said with its file', async () => {
      await mount({ [PUBLISH]: refused(RefusalCode.AlreadyPublished, 'x', { file: 'b.json' }) });
      await atStep('confirm');
      press('go on');
      expect(await screen.findByText('error: This folder already holds the published book b.json.')).toBeInTheDocument();
    });

    it('a book the validator refuses is said with its problems', async () => {
      await mount({ [PUBLISH]: refused('invalid', 'x', { problems: ['no title', 'no year'] }) });
      await atStep('confirm');
      press('go on');
      expect(await screen.findByText('error: The book does not pass the validator, so the repository would refuse it:')).toBeInTheDocument();
      expect(screen.getByText('problems: no title | no year')).toBeInTheDocument();
    });

    it('any other refusal is said in a sentence, and the dialog stays', async () => {
      await mount({ [PUBLISH]: { status: 403, payload: { error: 'read-only' } } });
      await atStep('confirm');
      press('go on');
      expect(await screen.findByText('error: Read-only.')).toBeInTheDocument();
      expect(screen.getByText('step: confirm')).toBeInTheDocument();
    });
  });

  describe('signing in', () => {
    it('a publish that needs a sign-in asks it for that repository, then publishes again', async () => {
      const { http } = await mount({ [PUBLISH]: twice(SIGN_IN_NEEDED, PUBLISHED), ...SIGNING_IN });
      await atStep('confirm');
      press('go on');
      await signIn();
      expect(await screen.findByText('notice: Published to Example Repository')).toBeInTheDocument();

      expect(sent(http, PUBLISH)).toEqual([
        { repository: FIRST.address, force: false }, { repository: FIRST.address, force: false },
      ]);

      expect(sent(http, SIGN_IN_CODE)).toEqual([{ repository: FIRST.address, email: 'o@example.org' }]);
    });

    it('a sign-in turned down sends nothing again, and the dialog stays', async () => {
      const { http } = await mount({ [PUBLISH]: SIGN_IN_NEEDED });
      await atStep('confirm');
      press('go on');
      fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await flush();
      expect(count(http, PUBLISH)).toBe(1);
      expect(screen.getByText('step: confirm')).toBeInTheDocument();
      expect(screen.getByText('error: -')).toBeInTheDocument();
    });

    it('still refused for the sign-in after signing in: said, not asked again', async () => {
      const { http } = await mount({ [PUBLISH]: SIGN_IN_NEEDED, ...SIGNING_IN });
      await atStep('confirm');
      press('go on');
      await signIn();
      expect(await screen.findByText('error: Sign in first.')).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(count(http, PUBLISH)).toBe(2);
    });

    it('a sign-in finished after the publishing ended sends nothing', async () => {
      const { http } = await mount({ [PUBLISH]: twice(SIGN_IN_NEEDED, PUBLISHED), ...SIGNING_IN });
      await atStep('confirm');
      press('go on');
      await screen.findByLabelText('E-mail address');
      press('cancel publishing');
      await screen.findByText('locked: no');
      await signIn();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await flush();
      expect(count(http, PUBLISH)).toBe(1);
    });
  });

  describe('an earlier attempt whose outcome is not known', () => {
    it('one that may have reached a listed repository asks which of its books it made', async () => {
      await mount({ [PUBLISH]: UNKNOWN });
      await atStep('confirm');
      press('go on');
      await screen.findByText('step: unknown');
      expect(screen.getByText('question: An earlier attempt to publish this book to Example Repository (built-in) may have reached it. Is one of these it?')).toBeInTheDocument();
      expect(screen.getByText('books: c1 (adoptable)')).toBeInTheDocument();
      expect(screen.getByText('again: None of these: publish again')).toBeInTheDocument();
    });

    it('no candidate of the earlier attempt: it says none was found', async () => {
      await mount({ [PUBLISH]: unknown({ address: FIRST.address, listed: true, books: [] }) });
      await atStep('confirm');
      press('go on');
      expect(await screen.findByText('error: No book like it was found there.')).toBeInTheDocument();
      expect(screen.getByText('books: - (adoptable)')).toBeInTheDocument();
    });

    it('None of these: publish again publishes to that repository, forced', async () => {
      const { http } = await mount({ [PUBLISH]: twice(UNKNOWN, PUBLISHED) });
      await atStep('confirm');
      press('go on');
      await screen.findByText('step: unknown');
      press('publish again');
      await screen.findByText('notice: Published to Example Repository');
      expect(sent(http, PUBLISH)[1]).toEqual({ repository: FIRST.address, force: true });
    });

    it('publishing again goes to the repository the attempt reached, named, when another was chosen', async () => {
      const { http } = await mount({ [PUBLISH]: twice(UNKNOWN, PUBLISHED) }, [FIRST, SECOND]);
      await atStep('choose');
      press('choose Other');
      await screen.findByText('chosen: 1');
      press('go on');
      await screen.findByText('step: confirm');
      press('go on');
      await screen.findByText('again: None of these: publish again to Example Repository (built-in)');
      press('publish again');
      await screen.findByText('locked: no');

      expect(sent(http, PUBLISH)).toEqual([
        { repository: SECOND.address, force: false }, { repository: FIRST.address, force: true },
      ]);
    });

    it('This is my book links the book to the one the earlier attempt made', async () => {
      const { http } = await mount({ [PUBLISH]: UNKNOWN, [ADOPT]: ok(linked()) });
      await atStep('confirm');
      press('go on');
      await screen.findByText('step: unknown');
      press('adopt c1');
      await screen.findByText('locked: no');
      expect(sent(http, ADOPT)).toEqual([{ repository: FIRST.address, book: 'c1' }]);
      expect(screen.getByText('step: -')).toBeInTheDocument();
    });

    it('publishing again unanswered says the app is not responding, and the dialog stays', async () => {
      await mount({ [PUBLISH]: twice(UNKNOWN, new Error('down')) });
      await atStep('confirm');
      press('go on');
      await screen.findByText('step: unknown');
      press('publish again');
      expect(await screen.findByText(`error: ${NOT_RESPONDING}`)).toBeInTheDocument();
      expect(screen.getByText('step: unknown')).toBeInTheDocument();
    });

    it('a link unanswered says the app is not responding, and the dialog stays', async () => {
      await mount({ [PUBLISH]: UNKNOWN, [ADOPT]: new Error('down') });
      await atStep('confirm');
      press('go on');
      await screen.findByText('step: unknown');
      press('adopt c1');
      expect(await screen.findByText(`error: ${NOT_RESPONDING}`)).toBeInTheDocument();
      expect(screen.getByText('step: unknown')).toBeInTheDocument();
    });

    it('a candidate not the same as this book is said, and the dialog stays', async () => {
      await mount({ [PUBLISH]: UNKNOWN, [ADOPT]: refused(RefusalCode.NotTheSame, 'x') });
      await atStep('confirm');
      press('go on');
      await screen.findByText('step: unknown');
      press('adopt c1');
      expect(await screen.findByText('error: That book is not the same as this one.')).toBeInTheDocument();
      expect(screen.getByText('step: unknown')).toBeInTheDocument();
    });

    it('linking that needs a sign-in asks it, then links again', async () => {
      const { http } = await mount({
        [PUBLISH]: UNKNOWN, [ADOPT]: twice(SIGN_IN_NEEDED, ok(linked())), ...SIGNING_IN,
      });

      await atStep('confirm');
      press('go on');
      await screen.findByText('step: unknown');
      press('adopt c1');
      await signIn();
      await screen.findByText('locked: no');
      expect(count(http, ADOPT)).toBe(2);
    });

    it('one to a repository no longer listed leaves only publishing anyway to the one chosen, forced', async () => {
      const gone = unknown({ address: 'https://gone.example.org', listed: false });
      const { http } = await mount({ [PUBLISH]: twice(gone, PUBLISHED) });
      await atStep('confirm');
      press('go on');
      await screen.findByText('step: unknown-unlisted');
      expect(screen.getByText('question: An earlier attempt to publish this book to https://gone.example.org may have reached it. That repository is no longer in your list.')).toBeInTheDocument();
      press('go on');
      await screen.findByText('locked: no');
      expect(sent(http, PUBLISH)[1]).toEqual({ repository: FIRST.address, force: true });
    });
  });

  describe('ending the publishing', () => {
    it.each([
      ['choosing the repository', 'choose', {}, [FIRST, SECOND]],
      ['asked to confirm', 'confirm', {}, [FIRST]],
      ['shown the duplicates', 'duplicates', { [DUPLICATES()]: ok({ books: [candidate('c1')] }) }, [FIRST]],
    ])('cancelling while %s sends nothing, says nothing and releases the transcript', async (_, step, routes, repositories) => {
      const { http } = await mount(routes, repositories);
      await atStep(step);
      press('cancel publishing');
      await ended();
      expect(count(http, PUBLISH)).toBe(0);
    });

    it.each([
      ['asked about an earlier attempt', UNKNOWN, 'unknown'],
      ['asked to publish anyway', unknown({ address: 'https://gone.example.org', listed: false }), 'unknown-unlisted'],
    ])('cancelling while %s sends nothing more, says nothing and releases the transcript', async (_, answer, step) => {
      const { http } = await mount({ [PUBLISH]: answer });
      await atStep('confirm');
      press('go on');
      await screen.findByText(`step: ${step}`);
      press('cancel publishing');
      await ended();
      expect(count(http, PUBLISH)).toBe(1);
    });

    it('an answer to a publishing already ended does nothing', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = await mount({ [PUBLISH]: () => answer.promise });
      await atStep('confirm');
      press('go on');
      await screen.findByText('busy: yes');
      press('cancel publishing');
      await ended();
      await act(async () => answer.resolve(PUBLISHED));
      await flush();
      expect(screen.getByText('notice: -')).toBeInTheDocument();
      expect(count(http, 'GET /api/books/a')).toBe(1);
    });

    it('a look answered after the publishing ended does nothing', async () => {
      const looked = deferred<RawAnswer>();
      await mount({ [DUPLICATES()]: () => looked.promise });
      await atStep('checking');
      press('cancel publishing');
      await ended();
      await act(async () => looked.resolve(ok({ books: [candidate('c1')] })));
      await flush();
      expect(screen.getByText('step: -')).toBeInTheDocument();
    });

    it.each([
      ['looking for duplicates', { [DUPLICATES()]: bug }, false],
      ['publishing', { [PUBLISH]: bug }, true],
    ])('a bug while %s ends the publishing and releases the transcript', async (_, routes, goes) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount(routes);
      await passDetails();

      if (goes) {
        await screen.findByText('step: confirm');
        press('go on');
      }

      await screen.findByText('locked: no');
      expect(screen.getByText('step: -')).toBeInTheDocument();
      expect(error).toHaveBeenCalled();
    });

    it('a bug while linking ends the publishing and releases the transcript', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount({ [PUBLISH]: UNKNOWN, [ADOPT]: bug });
      await atStep('confirm');
      press('go on');
      await screen.findByText('step: unknown');
      press('adopt c1');
      await screen.findByText('locked: no');
      expect(screen.getByText('step: -')).toBeInTheDocument();
      expect(error).toHaveBeenCalled();
    });
  });

  describe('the publisher', () => {
    const Leaving = () => {
      const [here, setHere] = useState(true);
      const { publish } = useSync();

      return (
        <div>
          {here && <PublishProvider><p>publisher here</p></PublishProvider>}
          <Act name="leave publishing" run={() => setHere(false)} />
          <Act name="start publishing" run={publish} />
        </div>
      );
    };

    it('a second publishing asked while one is under way is turned down at once', async () => {
      const captured: { run: Publisher | null } = { run: null };

      const Capturing = ({ children }: { children: ComponentChildren }) => {
        const sync = useSync();

        const value = useMemo(() => ({
          ...sync,
          setPublisher: (run: Publisher | null) => {
            captured.run = run;
            sync.setPublisher(run);
          },
        }), [sync]);

        return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
      };

      const { http } = await mountReview(
        <SyncProvider>
          <DetailsProvider>
            <Capturing><PublishProvider><p>publisher here</p></PublishProvider></Capturing>
          </DetailsProvider>
        </SyncProvider>,
        {
          routes: {
            'GET /api/books/a/sync': ok(LOCAL),
            'GET /api/repositories': ok({ repositories: [FIRST] }),
            'GET /api/books/a/details': ok(details()),
          },
        },
      );

      await waitFor(() => expect(captured.run).not.toBeNull());

      act(() => {
        captured.run?.('a', [FIRST]).catch(() => {});
      });

      await waitFor(() => expect(count(http, 'GET /api/books/a/details')).toBe(1));
      let second: SyncView | null | undefined;

      await act(async () => {
        second = await captured.run?.('a', [FIRST]);
      });

      expect(second).toBeNull();
      expect(count(http, 'GET /api/books/a/details')).toBe(1);
    });

    it('is given to sync while the provider lives, and taken back after', async () => {
      const { http } = await mountReview(
        <SyncProvider><DetailsProvider><Leaving /></DetailsProvider></SyncProvider>,
        {
          routes: {
            'GET /api/books/a/sync': ok(LOCAL),
            'GET /api/repositories': ok({ repositories: [FIRST] }),
            'GET /api/books/a/details': ok(details()),
          },
        },
      );

      await waitFor(() => expect(count(http, 'GET /api/books/a/sync')).toBe(1));
      press('leave publishing');
      await waitFor(() => expect(screen.queryByText('publisher here')).toBeNull());
      const listed = count(http, 'GET /api/repositories');
      press('start publishing');
      await flush();
      expect(count(http, 'GET /api/repositories')).toBe(listed);
      expect(count(http, 'GET /api/books/a/details')).toBe(0);
    });
  });
});
