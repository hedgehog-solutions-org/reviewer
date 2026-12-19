import {
  useEffect, useLayoutEffect, useMemo, useRef, useState,
} from 'preact/hooks';
import type { Answer } from '@api/answer';
import useAsk from '@hooks/use-ask';
import type { Repository, RepositoryRef } from '@typings/repository';
import { RefusalCode } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import useAliveRef from '@hooks/use-alive-ref';
import { useTranslator } from '@i18n/provider';
import { PublishOutcome, PublishStep } from '@models/sync/publish-steps';
import UnknownPublication from '@models/sync/unknown-publication';
import type { Publisher } from '@typings/sync-context';
import type { Publish, PublishQuestion } from '@typings/publish-context';
import { DetailsOutcome, DetailsPurpose, useDetails } from '../details';
import reportBug from '../services/report-bug';
import { useSync } from '../sync';
import { PublishFocus } from './publish-context';
import PublishAttempt from './publish-attempt';
import usePublishSending from './use-publish-sending';

const AFTER_DETAILS: Readonly<Record<DetailsOutcome, PublishOutcome>> = {
  [DetailsOutcome.Saved]: PublishOutcome.Saved,
  [DetailsOutcome.Unchanged]: PublishOutcome.Unchanged,
  [DetailsOutcome.Cancelled]: PublishOutcome.Cancelled,
};

const usePublishValue = (): Publish => {
  const { open } = useDetails();
  const { setPublisher } = useSync();
  const i18n = useTranslator();
  const { ask, answer } = useAsk<SyncView | null>(null);
  const aliveRef = useAliveRef();
  // WHY: cleared when the question ends, so an answer for a publishing already ended is dropped.
  const attemptRef = useRef<PublishAttempt | null>(null);
  const [question, setQuestion] = useState<PublishQuestion | null>(null);

  const current = (attempt: PublishAttempt) => attemptRef.current === attempt;

  const show = (attempt: PublishAttempt) => {
    if (current(attempt)) {
      setQuestion(attempt.snapshot());
    }
  };

  const end = (attempt: PublishAttempt, view: SyncView | null) => {
    if (!current(attempt)) {
      return;
    }

    attemptRef.current = null;
    setQuestion(null);
    answer(view);
  };

  const sending = usePublishSending({ current, show, end });

  const failed = (attempt: PublishAttempt) => (error: unknown) => {
    reportBug(error);
    end(attempt, null);
  };

  const check = async (attempt: PublishAttempt, repository: RepositoryRef) => {
    attempt.aimAt(repository);
    const named = repository.name;
    attempt.show(PublishStep.Checking, i18n.t('publishChecking', { repository: named }), { named });
    const got = await sending.duplicates(attempt, repository);

    if (!current(attempt) || attempt.target !== repository) {
      return;
    }

    const books = got?.ok ? got.data.books : [];
    let outcome = books.length > 0 ? PublishOutcome.Found : PublishOutcome.NotFound;

    if (!got?.ok) {
      outcome = PublishOutcome.Refused;
    }

    if (attempt.steps.next(PublishStep.Checking, outcome) === PublishStep.Duplicates) {
      attempt.show(PublishStep.Duplicates, i18n.t('publishDuplicates'), { books });
    } else {
      attempt.show(PublishStep.Confirm, i18n.t('publishConfirm', { repository: named }), { named });
    }

    if (!got) {
      attempt.say(i18n.t('notResponding'));
    } else if (!got.ok) {
      attempt.refused(got);
    }

    attempt.focusOn(PublishFocus.Go);
    show(attempt);
  };

  const showUnknown = (attempt: PublishAttempt, got: Answer<unknown>) => {
    const { repositories, chosen } = attempt;
    const unknown = UnknownPublication.of(got.refusal ?? {}, repositories, chosen, i18n);
    attempt.redirect(unknown.target);
    const outcome = unknown.listed ? PublishOutcome.Unknown : PublishOutcome.UnknownUnlisted;

    if (attempt.steps.next(attempt.step, outcome) === PublishStep.UnknownUnlisted) {
      attempt.show(PublishStep.UnknownUnlisted, unknown.question, { named: unknown.named });
      attempt.focusOn(PublishFocus.Go);
    } else {
      const { books, again, named } = unknown;

      attempt.show(PublishStep.Unknown, unknown.question, {
        books, again, named, adoptable: true,
      });

      if (books.length === 0 && unknown.none) {
        attempt.say(unknown.none);
      }

      attempt.focusOn(PublishFocus.Again);
    }

    show(attempt);
  };

  const publish = (attempt: PublishAttempt, repository: RepositoryRef, force: boolean) => (
    sending.publish(attempt, repository, force, (got) => {
      if (got.code !== RefusalCode.PublicationUnknown) {
        return false;
      }

      showUnknown(attempt, got);

      return true;
    })
  );

  const adopt = (attempt: PublishAttempt, repository: RepositoryRef, book: string) => (
    sending.link(attempt, repository, book, (got) => {
      if (got.code !== RefusalCode.NotTheSame) {
        return false;
      }

      attempt.say(i18n.t('publishNotTheSame'));
      show(attempt);

      return true;
    })
  );

  const publisher = async (bookId: string, repositories: readonly Repository[]) => {
    if (attemptRef.current) {
      return null;
    }

    const attempt = new PublishAttempt(bookId, repositories, i18n);
    attemptRef.current = attempt;

    const outcome = await open(bookId, DetailsPurpose.Publishing).catch((error: unknown) => {
      attemptRef.current = null;
      throw error;
    });

    const next = attempt.steps.next(PublishStep.Details, AFTER_DETAILS[outcome]);

    if (!current(attempt) || !aliveRef.current || next === PublishStep.Closed) {
      if (current(attempt)) {
        attemptRef.current = null;
      }

      return null;
    }

    const closed = ask();
    const [only] = repositories;

    if (next === PublishStep.Checking && only) {
      check(attempt, only).catch(failed(attempt));
    } else {
      attempt.show(PublishStep.Choose, '');
      attempt.focusOn(PublishFocus.Repository);
      show(attempt);
    }

    return closed;
  };

  const publisherRef = useRef<Publisher>(publisher);

  useLayoutEffect(() => {
    publisherRef.current = publisher;
  });

  useEffect(() => {
    setPublisher((bookId, repositories) => publisherRef.current(bookId, repositories));

    return () => {
      setPublisher(null);
      attemptRef.current = null;
    };
  }, [setPublisher]);

  const act = (run: (attempt: PublishAttempt) => Promise<void> | void) => {
    const attempt = attemptRef.current;

    if (!attempt || attempt.busy) {
      return;
    }

    Promise.resolve().then(() => run(attempt)).catch(failed(attempt));
  };

  const actions = {
    choose: (index: number) => act((attempt) => {
      attempt.choose(index);
      show(attempt);
    }),
    go: () => act((attempt) => {
      if (attempt.step === PublishStep.Choose) {
        const repository = attempt.repositories[attempt.choice];
        const next = attempt.steps.next(PublishStep.Choose, PublishOutcome.Chosen);

        return repository && next === PublishStep.Checking ? check(attempt, repository) : undefined;
      }

      const { target, step } = attempt;

      return target ? publish(attempt, target, step === PublishStep.UnknownUnlisted) : undefined;
    }),
    again: () => act((attempt) => (
      attempt.target ? publish(attempt, attempt.target, true) : undefined
    )),
    adopt: (book: string) => act((attempt) => (
      attempt.target ? adopt(attempt, attempt.target, book) : undefined
    )),
    cancel: () => {
      const attempt = attemptRef.current;

      if (attempt) {
        end(attempt, null);
      }
    },
  };

  const actionsRef = useRef(actions);

  useLayoutEffect(() => {
    actionsRef.current = actions;
  });

  const stable = useMemo<Omit<Publish, 'question'>>(() => ({
    choose: (index) => actionsRef.current.choose(index),
    go: () => actionsRef.current.go(),
    again: () => actionsRef.current.again(),
    adopt: (book) => actionsRef.current.adopt(book),
    cancel: () => actionsRef.current.cancel(),
  }), []);

  return useMemo(() => ({ question, ...stable }), [question, stable]);
};

export default usePublishValue;
