import { useMemo } from 'preact/hooks';
import type { RepositoryRef } from '@typings/repository';
import { RepositoryAction } from '@models/search/repositories-model';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import { useRepositoryMessagesSeams } from '../repository-messages';
import useRequest from '../services/use-request';
import { useSignIn } from '../sign-in';
import { RowControl } from './focus-request';
import type { ListedRepositories } from './use-listed-repositories';

export interface RepositoryActions {
  add(address: string): void;
  remove(address: string): void;
  signIn(repository: RepositoryRef): void;
  signOut(repository: RepositoryRef): void;
}

interface Needs {
  readonly model: ListedRepositories['model'];
  readonly aliveRef: ListedRepositories['aliveRef'];
  read: ListedRepositories['read'];
  redraw: ListedRepositories['redraw'];
  setProblem: ListedRepositories['setProblem'];
  focusOn(address: string | null, control: RowControl | null): void;
  clearAddress(): void;
}

const starting = (started: Promise<void>): void => {
  started.catch(reportBug);
};

const useRepositoryActions = ({
  model, aliveRef, read, redraw, setProblem, focusOn, clearAddress,
}: Needs): RepositoryActions => {
  const { repositories, account } = useServices();
  const signInQuestion = useSignIn();
  const { refresh: refreshMessages } = useRepositoryMessagesSeams();
  const { run: create } = useRequest((address: string) => repositories.create(address));
  const { run: erase } = useRequest((address: string) => repositories.delete(address));
  const { run: signOutOf } = useRequest((address: string) => account.signOut(address));

  return useMemo(() => {
    // WHY: one action at a time; an error left when it ends is shown as the list's problem.
    const run = async (
      action: RepositoryAction,
      address: string | null,
      work: () => Promise<void>,
    ) => {
      if (!model.begin(action, address)) {
        return;
      }

      redraw();

      try {
        await work();
      } finally {
        model.end();
      }

      if (!aliveRef.current) {
        return;
      }

      if (model.error) {
        const orphan = model.error;
        setProblem({ say: () => orphan });
      }

      redraw();
    };

    const accountControl = (address: string) => (
      model.rows.find((row) => row.address === address)?.signedIn
        ? RowControl.SignOut : RowControl.SignIn
    );

    const add = (address: string) => run(RepositoryAction.Add, null, async () => {
      const answer = await create(address.trim());

      if (!aliveRef.current) {
        return;
      }

      if (answer?.ok) {
        model.added(answer.data);
        clearAddress();
        refreshMessages().catch(reportBug);
      } else {
        model.fail(null, answer);
      }

      focusOn(null, null);
    });

    const remove = (address: string) => run(RepositoryAction.Remove, address, async () => {
      const answer = await erase(address);

      if (!aliveRef.current) {
        return;
      }

      if (answer?.ok) {
        model.take(answer.data);
      } else {
        model.fail(address, answer);
        await read();
      }

      if (model.rows.some((row) => row.address === address)) {
        focusOn(address, RowControl.Remove);
      } else {
        focusOn(null, null);
      }
    });

    const signIn = (repository: RepositoryRef) => run(
      RepositoryAction.SignIn,
      repository.address,
      async () => {
        await signInQuestion.ask(repository);
        await read();

        if (aliveRef.current) {
          focusOn(repository.address, accountControl(repository.address));
        }
      },
    );

    const signOut = (repository: RepositoryRef) => run(
      RepositoryAction.SignOut,
      repository.address,
      async () => {
        const answer = await signOutOf(repository.address);

        if (!aliveRef.current) {
          return;
        }

        if (answer?.ok) {
          model.signedOut(repository.address, answer.data.sessionEnded !== false);
        } else {
          model.fail(repository.address, answer);
        }

        await read();

        if (aliveRef.current) {
          focusOn(repository.address, accountControl(repository.address));
        }
      },
    );

    return {
      add: (address) => starting(add(address)),
      remove: (address) => starting(remove(address)),
      signIn: (repository) => starting(signIn(repository)),
      signOut: (repository) => starting(signOut(repository)),
    };
  }, [model, aliveRef, read, redraw, setProblem, focusOn, clearAddress, create, erase, signOutOf,
    signInQuestion, refreshMessages]);
};

export default useRepositoryActions;
