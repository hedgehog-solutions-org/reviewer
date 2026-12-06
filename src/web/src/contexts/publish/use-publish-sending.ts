import type { Answer } from '@api/answer';
import type { RepositoryRef } from '@typings/repository';
import { RefusalCode } from '@domain/sync';
import type { SyncView } from '@typings/sync';
import { useTranslator } from '@i18n/provider';
import { useServices } from '../services';
import useRequest from '../services/use-request';
import { useSignIn } from '../sign-in';
import type PublishAttempt from './publish-attempt';

type Refused = (got: Answer<SyncView>) => boolean;

interface Needs {
  current(attempt: PublishAttempt): boolean;
  show(attempt: PublishAttempt): void;
  end(attempt: PublishAttempt, view: SyncView | null): void;
}

const usePublishSending = ({ current, show, end }: Needs) => {
  const { sync } = useServices();
  const { ask: askSignIn } = useSignIn();
  const i18n = useTranslator();

  const { run: lookFor } = useRequest((id: string, address: string) => (
    sync.getDuplicates(id, address)
  ));

  const { run: sendPublish } = useRequest((id: string, address: string, force: boolean) => (
    sync.publish(id, address, force)
  ));

  const { run: sendLink } = useRequest((id: string, address: string, book: string) => (
    sync.link(id, address, book)
  ));

  const request = async <T>(
    attempt: PublishAttempt,
    send: () => Promise<Answer<T> | null>,
  ): Promise<Answer<T> | null> => {
    attempt.wait(true);
    attempt.say('');
    show(attempt);

    try {
      const got = await send();

      if (!got) {
        attempt.say(i18n.t('notResponding'));
      }

      return got;
    } finally {
      attempt.wait(false);
      show(attempt);
    }
  };

  const settle = async (
    attempt: PublishAttempt,
    repository: RepositoryRef,
    send: () => Promise<Answer<SyncView> | null>,
    refused: Refused,
  ): Promise<void> => {
    let got = await request(attempt, send);

    if (!got || !current(attempt)) {
      return;
    }

    if (!got.ok && got.code === RefusalCode.SignInNeeded) {
      if (!await askSignIn(repository) || !current(attempt)) {
        return;
      }

      // WHY: signed in and still refused, it is said below and not asked again.
      got = await request(attempt, send);
    }

    if (!got || !current(attempt)) {
      return;
    }

    if (got.ok) {
      end(attempt, got.data);
    } else if (!refused(got)) {
      attempt.refused(got);
      show(attempt);
    }
  };

  return {
    duplicates: (attempt: PublishAttempt, repository: RepositoryRef) => request(
      attempt,
      () => lookFor(attempt.bookId, repository.address),
    ),
    publish: (attempt: PublishAttempt, to: RepositoryRef, force: boolean, refused: Refused) => (
      settle(attempt, to, () => sendPublish(attempt.bookId, to.address, force), refused)
    ),
    link: (attempt: PublishAttempt, to: RepositoryRef, book: string, refused: Refused) => (
      settle(attempt, to, () => sendLink(attempt.bookId, to.address, book), refused)
    ),
  };
};

export default usePublishSending;
