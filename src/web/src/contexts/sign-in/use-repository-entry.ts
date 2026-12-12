import { useCallback, useEffect, useState } from 'preact/hooks';
import type { Repository, RepositoryRef } from '@typings/repository';
import speaksRules from '@domain/protocol';
import useAliveRef from '@hooks/use-alive-ref';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';

export interface RepositoryEntry {
  readonly showAddress: boolean;
  readonly hasRules: boolean;
  reload(): Promise<void>;
}

const useRepositoryEntry = (repository: RepositoryRef): RepositoryEntry => {
  const { repositories } = useServices();
  const { run } = useRequest(() => repositories.getAll());
  const [entry, setEntry] = useState<Repository | null>(null);
  const aliveRef = useAliveRef();
  const { address } = repository;

  const reload = useCallback(async () => {
    const list = await run();

    const found = list?.ok
      ? list.data.repositories.find((item) => item.address === address)
      : undefined;

    if (aliveRef.current && found) {
      setEntry(found);
    }
  }, [run, address, aliveRef]);

  useEffect(() => {
    reload().catch(reportBug);
  }, [reload]);

  // WHY: a name alone could be any repository's, so the address goes only for the built-in one.
  return {
    showAddress: !entry?.builtIn,
    hasRules: speaksRules(entry?.protocol ?? null),
    reload,
  };
};

export default useRepositoryEntry;
