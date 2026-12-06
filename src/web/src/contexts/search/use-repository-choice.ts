import { useCallback, useState } from 'preact/hooks';
import type { Repository } from '@typings/repository';
import { useTranslator } from '@i18n/provider';
import refusalSentence from '@models/refusal-sentence';
import type { AliveRef } from '@hooks/use-alive-ref';
import { useServices } from '../services';
import useRequest from '../services/use-request';

export interface RepositoryChoice {
  readonly repositories: readonly Repository[];
  readonly chosen: Repository | null;
  readonly failure: string | null;
  read(): Promise<Repository | null>;
  choose(address: string): void;
}

const useRepositoryChoice = (aliveRef: AliveRef): RepositoryChoice => {
  const { repositories: api } = useServices();
  const i18n = useTranslator();
  const { run: readList } = useRequest(() => api.getAll());
  const [repositories, setRepositories] = useState<readonly Repository[]>([]);
  const [address, setAddress] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const read = useCallback(async (): Promise<Repository | null> => {
    setFailure(null);
    const answer = await readList();

    if (!aliveRef.current) {
      return null;
    }

    if (answer?.ok) {
      const listed = answer.data.repositories;
      const first = listed[0] ?? null;
      setRepositories(listed);
      setAddress(first?.address ?? null);

      return first;
    }

    setFailure(answer ? refusalSentence(answer, i18n) : i18n.t('notResponding'));

    return null;
  }, [aliveRef, readList, i18n]);

  const chosen = repositories.find((one) => one.address === address) ?? repositories[0] ?? null;

  return {
    repositories, chosen, failure, read, choose: setAddress,
  };
};

export default useRepositoryChoice;
