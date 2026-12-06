import { useEffect, useState } from 'preact/hooks';
import type { RepositoryRef } from '@typings/repository';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';

// WHY: a name alone could be any repository's, so the address goes only for the built-in one.
const useAddressShown = (repository: RepositoryRef): boolean => {
  const { repositories } = useServices();
  const { run } = useRequest(() => repositories.getAll());
  const [shown, setShown] = useState(true);

  useEffect(() => {
    let current = true;

    run().then((list) => {
      const entry = list?.ok
        ? list.data.repositories.find((item) => item.address === repository.address)
        : undefined;

      if (current && entry?.builtIn) {
        setShown(false);
      }
    }).catch(reportBug);

    return () => {
      current = false;
    };
  }, [run, repository.address]);

  return shown;
};

export default useAddressShown;
