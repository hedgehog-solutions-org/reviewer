import { useCallback } from 'preact/hooks';
import type { SyncView } from '@typings/sync';
import { useServices } from '../services';
import useRequest from '../services/use-request';

const useLocalChanges = (): (bookId: string) => Promise<SyncView | null> => {
  const { sync } = useServices();
  const { run } = useRequest((id: string) => sync.get(id));

  return useCallback(async (bookId: string) => {
    const answer = await run(bookId);

    return answer?.ok ? answer.data : null;
  }, [run]);
};

export default useLocalChanges;
