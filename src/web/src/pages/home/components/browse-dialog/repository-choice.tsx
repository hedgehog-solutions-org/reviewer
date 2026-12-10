import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import RepositoryLabel from '@models/search/repository-label';
import { labelTip } from '@components/tooltip/tip';

const RepositoryChoice = () => {
  const i18n = useTranslator();

  const {
    repositories, repository, busy, setRepository,
  } = useSearch();

  const labels = new RepositoryLabel(i18n);
  const name = i18n.t('browseRepository');

  return (
    <select
      className="browse__repository"
      {...labelTip(name)}
      hidden={repositories.length < 2}
      disabled={busy}
      value={repository ?? ''}
      onChange={(event) => setRepository(event.currentTarget.value)}
    >
      {repositories.map((one) => (
        <option key={one.address} value={one.address}>{labels.of(one)}</option>
      ))}
    </select>
  );
};

export default RepositoryChoice;
