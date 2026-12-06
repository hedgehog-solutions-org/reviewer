import { useApp } from '@contexts/app';
import type { RecentFolder as Folder } from '@typings/app';
import { useTranslator } from '@i18n/provider';

interface Props {
  folder: Folder;
}

const RecentFolder = ({ folder }: Props) => {
  const i18n = useTranslator();
  const { openFolder, forgetRecent } = useApp();

  return (
    <li className={folder.exists ? 'recent__item' : 'recent__item recent__item--missing'}>
      <button
        className="recent__open"
        type="button"
        disabled={!folder.exists}
        title={folder.exists ? folder.path : i18n.t('recentMissing')}
        onClick={() => openFolder(folder.path)}
      >
        <span className="recent__name">{folder.name}</span>
        <span className="recent__path">{`‎${folder.path}`}</span>
      </button>

      <button
        className="recent__forget"
        type="button"
        title={i18n.t('recentForget')}
        onClick={() => forgetRecent(folder.path)}
      >
        ✕
      </button>
    </li>
  );
};

export default RecentFolder;
