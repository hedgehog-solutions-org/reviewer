import { useEffect, useState } from 'preact/hooks';
import useAliveRef from '@hooks/use-alive-ref';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';

const useShowRepositoryAddress = (address: string): boolean => {
  const { repositories } = useServices();
  const { run } = useRequest(() => repositories.getAll());
  const [builtInAddress, setBuiltInAddress] = useState<string | null>(null);
  const aliveRef = useAliveRef();

  useEffect(() => {
    const read = async () => {
      const list = await run();

      if (aliveRef.current && list?.ok) {
        setBuiltInAddress(list.data.repositories.find((item) => item.builtIn)?.address ?? null);
      }
    };

    read().catch(reportBug);
  }, [run, aliveRef]);

  // WHY: a name alone could be any repository's, so the address goes only for the built-in one.
  return address !== builtInAddress;
};

export default useShowRepositoryAddress;
