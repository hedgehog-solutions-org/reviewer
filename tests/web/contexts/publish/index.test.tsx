import { act, fireEvent, waitFor } from '@testing-library/preact';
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
import { findElement, getElement, queryElement } from '../../support/elements';
import { type Route, ok } from '../../support/fake-http';
import mountReview from '../../support/mount-review';
import { findProbeReading, probeReading } from '../../support/probe-reading';
import {
  ADOPT, DUPLICATES, FIRST, PUBLISH, PUBLISHED, SECOND, SIGN_IN, SIGN_IN_CODE, candidate,
  mountPublish, passDetails, refused, sent, startPublishing,
} from '../../support/mount-publish';
import { press } from '../../support/review-probe';
import { LOCAL, linked } from '../../support/sync-views';
import flush from '../../support/flush';
import { t } from '../../support/words';

const NOT_RESPONDING = t('notResponding');
const SIGN_IN_REFUSAL = 'Sign in first.';
const SIGN_IN_NEEDED = refused(RefusalCode.SignInNeeded, SIGN_IN_REFUSAL);
const READ_ONLY = 'read-only';
const READ_ONLY_SAID = 'Read-only.';
const PUBLISHED_SAID = t('published', { repository: FIRST.name });
const FIRST_LABEL = t('repositoryLabelBuiltIn', { name: FIRST.name });
const GONE_ADDRESS = 'https://gone.example.org';
const FILE = 'b.json';
const PROBLEMS = ['no title', 'no year'];
const EMAIL = 'o@example.org';
const CODE = '123456';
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
  await findProbeReading('step', step);
};

const signIn = async () => {
  fireEvent.input(await findElement('.sign-in__input--email'), { target: { value: EMAIL } });
  fireEvent.click(getElement('.sign-in__submit'));
  fireEvent.input(await findElement('.sign-in__input--code'), { target: { value: CODE } });
  fireEvent.click(getElement('.sign-in__rules-checkbox'));
  fireEvent.click(getElement('.sign-in__submit'));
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
  await findProbeReading('locked', 'no');
  expect(probeReading('step')).toBe('-');
  expect(probeReading('notice')).toBe('-');
};

describe('<PublishProvider>', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('the order of the steps', () => {
    it('publishing first opens the book’s details for publishing, and asks nothing of the repository before they are continued', async () => {
      const { http } = await mount();
      await startPublishing();
      expect(probeReading('step')).toBe('-');
      expect(probeReading('locked')).toBe('yes');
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
      expect(probeReading('repositories')).toBe('Example Repository, Other');
      expect(probeReading('chosen')).toBe('0');
      expect(count(http, DUPLICATES())).toBe(0);
    });

    it('going on with a repository chosen looks for its books of the same archive file', async () => {
      const { http } = await mount({}, [FIRST, SECOND]);
      await atStep('choose');
      press('choose Other');
      await findProbeReading('chosen', '1');
      press('go on');
      await findProbeReading('step', 'confirm');
      expect(count(http, DUPLICATES(SECOND))).toBe(1);
      expect(count(http, DUPLICATES(FIRST))).toBe(0);
    });

    it('while it looks it says so, busy', async () => {
      const looked = deferred<RawAnswer>();
      await mount({ [DUPLICATES()]: () => looked.promise });
      await atStep('checking');
      expect(probeReading('question')).toBe(t('publishChecking', { repository: FIRST.name }));
      expect(probeReading('busy')).toBe('yes');
      await act(async () => looked.resolve(ok({ books: [] })));
      await findProbeReading('busy', 'no');
    });

    it('no book of the same archive file there: it asks to confirm publishing to that repository', async () => {
      await mount();
      await atStep('confirm');
      expect(probeReading('question')).toBe(t('publishConfirm', { repository: FIRST.name }));
      expect(probeReading('books')).toBe('-');
    });

    it('books of the same archive file there are shown, and publishing mine anyway is not forced', async () => {
      const { http } = await mount({ [DUPLICATES()]: ok({ books: [candidate('c1')] }) });
      await atStep('duplicates');
      expect(probeReading('question')).toBe(t('publishDuplicates'));
      expect(probeReading('books')).toBe('c1');
      press('go on');

      await waitFor(() => expect(sent(http, PUBLISH)).toEqual([
        { repository: FIRST.address, force: false },
      ]));
    });

    it('the look refused: it asks to confirm, saying why', async () => {
      await mount({ [DUPLICATES()]: { status: 403, payload: { error: READ_ONLY_SAID } } });
      await atStep('confirm');
      expect(probeReading('error')).toBe(READ_ONLY_SAID);
    });

    it('a duplicates lookup with no answer asks to confirm and says the app did not answer', async () => {
      await mount({ [DUPLICATES()]: new Error('down') });
      await atStep('confirm');
      expect(probeReading('error')).toBe(NOT_RESPONDING);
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
      await findProbeReading('notice', PUBLISHED_SAID);
      expect(probeReading('step')).toBe('-');
      expect(probeReading('locked')).toBe('no');
      expect(count(http, 'GET /api/books')).toBe(2);
      expect(count(http, 'GET /api/books/a')).toBe(2);
    });

    it('while it publishes it is busy', async () => {
      const answer = deferred<RawAnswer>();
      await mount({ [PUBLISH]: () => answer.promise });
      await atStep('confirm');
      press('go on');
      await findProbeReading('busy', 'yes');
      await act(async () => answer.resolve(PUBLISHED));
      await findProbeReading('locked', 'no');
    });

    it('a publish unanswered says the app is not responding, and the dialog stays', async () => {
      await mount({ [PUBLISH]: new Error('down') });
      await atStep('confirm');
      press('go on');
      await findProbeReading('error', NOT_RESPONDING);
      expect(probeReading('step')).toBe('confirm');
      expect(probeReading('locked')).toBe('yes');
    });

    it('a publish sent again after no answer is still not forced', async () => {
      const { http } = await mount({ [PUBLISH]: twice(new Error('down'), PUBLISHED) });
      await atStep('confirm');
      press('go on');
      await findProbeReading('error', NOT_RESPONDING);
      press('go on');
      await findProbeReading('notice', PUBLISHED_SAID);

      expect(sent(http, PUBLISH)).toEqual([
        { repository: FIRST.address, force: false }, { repository: FIRST.address, force: false },
      ]);
    });

    it('a folder already holding the published book is said with its file', async () => {
      await mount({ [PUBLISH]: refused(RefusalCode.AlreadyPublished, 'x', { file: FILE }) });
      await atStep('confirm');
      press('go on');
      await findProbeReading('error', t('publishAlready', { file: FILE }));
    });

    it('a book the validator refuses is said with its problems', async () => {
      await mount({ [PUBLISH]: refused('invalid', 'x', { problems: PROBLEMS }) });
      await atStep('confirm');
      press('go on');
      await findProbeReading('error', t('publishProblems'));
      expect(probeReading('problems')).toBe(PROBLEMS.join(' | '));
    });

    it('any other refusal is said in a sentence, and the dialog stays', async () => {
      await mount({ [PUBLISH]: { status: 403, payload: { error: READ_ONLY } } });
      await atStep('confirm');
      press('go on');
      await findProbeReading('error', READ_ONLY_SAID);
      expect(probeReading('step')).toBe('confirm');
    });
  });

  describe('signing in', () => {
    it('a publish that needs a sign-in asks it for that repository, then publishes again', async () => {
      const { http } = await mount({ [PUBLISH]: twice(SIGN_IN_NEEDED, PUBLISHED), ...SIGNING_IN });
      await atStep('confirm');
      press('go on');
      await signIn();
      await findProbeReading('notice', PUBLISHED_SAID);

      expect(sent(http, PUBLISH)).toEqual([
        { repository: FIRST.address, force: false }, { repository: FIRST.address, force: false },
      ]);

      expect(sent(http, SIGN_IN_CODE)).toEqual([{ repository: FIRST.address, email: EMAIL }]);
    });

    it('a sign-in turned down sends nothing again, and the dialog stays', async () => {
      const { http } = await mount({ [PUBLISH]: SIGN_IN_NEEDED });
      await atStep('confirm');
      press('go on');
      fireEvent.click(await findElement('.sign-in__cancel'));
      await waitFor(() => expect(queryElement('.dialog')).toBeNull());
      await flush();
      expect(count(http, PUBLISH)).toBe(1);
      expect(probeReading('step')).toBe('confirm');
      expect(probeReading('error')).toBe('-');
    });

    it('still refused for the sign-in after signing in: said, not asked again', async () => {
      const { http } = await mount({ [PUBLISH]: SIGN_IN_NEEDED, ...SIGNING_IN });
      await atStep('confirm');
      press('go on');
      await signIn();
      await findProbeReading('error', SIGN_IN_REFUSAL);
      expect(queryElement('.dialog')).toBeNull();
      expect(count(http, PUBLISH)).toBe(2);
    });

    it('a sign-in finished after the publishing ended sends nothing', async () => {
      const { http } = await mount({ [PUBLISH]: twice(SIGN_IN_NEEDED, PUBLISHED), ...SIGNING_IN });
      await atStep('confirm');
      press('go on');
      await findElement('.sign-in__input--email');
      press('cancel publishing');
      await findProbeReading('locked', 'no');
      await signIn();
      await waitFor(() => expect(queryElement('.dialog')).toBeNull());
      await flush();
      expect(count(http, PUBLISH)).toBe(1);
    });
  });

  describe('an earlier attempt whose outcome is not known', () => {
    it('one that may have reached a listed repository asks which of its books it made', async () => {
      await mount({ [PUBLISH]: UNKNOWN });
      await atStep('confirm');
      press('go on');
      await findProbeReading('step', 'unknown');
      expect(probeReading('question')).toBe(t('publishUnknown', { repository: FIRST_LABEL }));
      expect(probeReading('books')).toBe('c1 (adoptable)');
      expect(probeReading('again')).toBe(t('publishAgain'));
    });

    it('no candidate of the earlier attempt: it says none was found', async () => {
      await mount({ [PUBLISH]: unknown({ address: FIRST.address, listed: true, books: [] }) });
      await atStep('confirm');
      press('go on');
      await findProbeReading('error', t('publishNoneFound'));
      expect(probeReading('books')).toBe('- (adoptable)');
    });

    it('None of these: publish again publishes to that repository, forced', async () => {
      const { http } = await mount({ [PUBLISH]: twice(UNKNOWN, PUBLISHED) });
      await atStep('confirm');
      press('go on');
      await findProbeReading('step', 'unknown');
      press('publish again');
      await findProbeReading('notice', PUBLISHED_SAID);
      expect(sent(http, PUBLISH)[1]).toEqual({ repository: FIRST.address, force: true });
    });

    it('publishing again goes to the repository the attempt reached, named, when another was chosen', async () => {
      const { http } = await mount({ [PUBLISH]: twice(UNKNOWN, PUBLISHED) }, [FIRST, SECOND]);
      await atStep('choose');
      press('choose Other');
      await findProbeReading('chosen', '1');
      press('go on');
      await findProbeReading('step', 'confirm');
      press('go on');
      await findProbeReading('again', t('publishAgainTo', { repository: FIRST_LABEL }));
      press('publish again');
      await findProbeReading('locked', 'no');

      expect(sent(http, PUBLISH)).toEqual([
        { repository: SECOND.address, force: false }, { repository: FIRST.address, force: true },
      ]);
    });

    it('This is my book links the book to the one the earlier attempt made', async () => {
      const { http } = await mount({ [PUBLISH]: UNKNOWN, [ADOPT]: ok(linked()) });
      await atStep('confirm');
      press('go on');
      await findProbeReading('step', 'unknown');
      press('adopt c1');
      await findProbeReading('locked', 'no');
      expect(sent(http, ADOPT)).toEqual([{ repository: FIRST.address, book: 'c1' }]);
      expect(probeReading('step')).toBe('-');
    });

    it('publishing again unanswered says the app is not responding, and the dialog stays', async () => {
      await mount({ [PUBLISH]: twice(UNKNOWN, new Error('down')) });
      await atStep('confirm');
      press('go on');
      await findProbeReading('step', 'unknown');
      press('publish again');
      await findProbeReading('error', NOT_RESPONDING);
      expect(probeReading('step')).toBe('unknown');
    });

    it('a link unanswered says the app is not responding, and the dialog stays', async () => {
      await mount({ [PUBLISH]: UNKNOWN, [ADOPT]: new Error('down') });
      await atStep('confirm');
      press('go on');
      await findProbeReading('step', 'unknown');
      press('adopt c1');
      await findProbeReading('error', NOT_RESPONDING);
      expect(probeReading('step')).toBe('unknown');
    });

    it('a candidate not the same as this book is said, and the dialog stays', async () => {
      await mount({ [PUBLISH]: UNKNOWN, [ADOPT]: refused(RefusalCode.NotTheSame, 'x') });
      await atStep('confirm');
      press('go on');
      await findProbeReading('step', 'unknown');
      press('adopt c1');
      await findProbeReading('error', t('publishNotTheSame'));
      expect(probeReading('step')).toBe('unknown');
    });

    it('linking that needs a sign-in asks it, then links again', async () => {
      const { http } = await mount({
        [PUBLISH]: UNKNOWN, [ADOPT]: twice(SIGN_IN_NEEDED, ok(linked())), ...SIGNING_IN,
      });

      await atStep('confirm');
      press('go on');
      await findProbeReading('step', 'unknown');
      press('adopt c1');
      await signIn();
      await findProbeReading('locked', 'no');
      expect(count(http, ADOPT)).toBe(2);
    });

    it('one to a repository no longer listed leaves only publishing anyway to the one chosen, forced', async () => {
      const gone = unknown({ address: GONE_ADDRESS, listed: false });
      const { http } = await mount({ [PUBLISH]: twice(gone, PUBLISHED) });
      await atStep('confirm');
      press('go on');
      await findProbeReading('step', 'unknown-unlisted');
      expect(probeReading('question')).toBe(t('publishUnknownUnlisted', { repository: GONE_ADDRESS }));
      press('go on');
      await findProbeReading('locked', 'no');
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
      ['asked to publish anyway', unknown({ address: GONE_ADDRESS, listed: false }), 'unknown-unlisted'],
    ])('cancelling while %s sends nothing more, says nothing and releases the transcript', async (_, answer, step) => {
      const { http } = await mount({ [PUBLISH]: answer });
      await atStep('confirm');
      press('go on');
      await findProbeReading('step', step);
      press('cancel publishing');
      await ended();
      expect(count(http, PUBLISH)).toBe(1);
    });

    it('an answer to a publishing already ended does nothing', async () => {
      const answer = deferred<RawAnswer>();
      const { http } = await mount({ [PUBLISH]: () => answer.promise });
      await atStep('confirm');
      press('go on');
      await findProbeReading('busy', 'yes');
      press('cancel publishing');
      await ended();
      await act(async () => answer.resolve(PUBLISHED));
      await flush();
      expect(probeReading('notice')).toBe('-');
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
      expect(probeReading('step')).toBe('-');
    });

    it.each([
      ['looking for duplicates', { [DUPLICATES()]: bug }, false],
      ['publishing', { [PUBLISH]: bug }, true],
    ])('a bug while %s ends the publishing and releases the transcript', async (_, routes, goes) => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount(routes);
      await passDetails();

      if (goes) {
        await findProbeReading('step', 'confirm');
        press('go on');
      }

      await findProbeReading('locked', 'no');
      expect(probeReading('step')).toBe('-');
      expect(error).toHaveBeenCalled();
    });

    it('a bug while linking ends the publishing and releases the transcript', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {});
      await mount({ [PUBLISH]: UNKNOWN, [ADOPT]: bug });
      await atStep('confirm');
      press('go on');
      await findProbeReading('step', 'unknown');
      press('adopt c1');
      await findProbeReading('locked', 'no');
      expect(probeReading('step')).toBe('-');
      expect(error).toHaveBeenCalled();
    });
  });

  describe('the publisher', () => {
    const Leaving = () => {
      const [here, setHere] = useState(true);
      const { publish } = useSync();

      return (
        <div>
          {here && <PublishProvider><p className="probe__publisher" /></PublishProvider>}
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
            <Capturing><PublishProvider><p className="probe__publisher" /></PublishProvider></Capturing>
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
      await waitFor(() => expect(queryElement('.probe__publisher')).toBeNull());
      const listed = count(http, 'GET /api/repositories');
      press('start publishing');
      await flush();
      expect(count(http, 'GET /api/repositories')).toBe(listed);
      expect(count(http, 'GET /api/books/a/details')).toBe(0);
    });
  });
});
