import { useEffect } from 'preact/hooks';
import { useServices } from '@contexts/services';
import reportBug from '@contexts/services/report-bug';
import useRequest from '@contexts/services/use-request';

// WHY: a repository names itself; once a launch each is asked, so every list shows its name of now.
const RepositoryNames = () => {
  const { repositories } = useServices();
  const { run } = useRequest(() => repositories.refresh());

  useEffect(() => {
    run().catch(reportBug);
  }, [run]);

  return null;
};

export default RepositoryNames;
