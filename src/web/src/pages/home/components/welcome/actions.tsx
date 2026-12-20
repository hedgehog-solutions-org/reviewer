import { useState } from 'preact/hooks';
import { useApp, useDesktop } from '@contexts/app';
import FolderIcon from '@components/icons/folder';
import SearchIcon from '@components/icons/search';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import BrowseDialog from '../browse-dialog';

const Actions = () => {
  const i18n = useTranslator();
  const { chooseFolder } = useApp();
  const { isDesktop } = useDesktop();
  const [findShown, setFindShown] = useState(false);

  return (
    <div className="welcome__actions">
      <button
        className="welcome__action welcome__action--open"
        type="button"
        disabled={!isDesktop}
        {...tip(isDesktop ? '' : i18n.t('openFolderBrowser'))}
        onClick={chooseFolder}
      >
        <FolderIcon className="welcome__action-icon" />
        <span className="welcome__action-label">{i18n.t('openFolder')}</span>
      </button>

      <button
        className="welcome__action welcome__action--find"
        type="button"
        onClick={(event) => {
          // WHY: Safari does not focus a clicked button, and the dialog hands the focus back to it.
          event.currentTarget.focus();
          setFindShown(true);
        }}
      >
        <SearchIcon className="welcome__action-icon" />
        <span className="welcome__action-label">{i18n.t('findBook')}</span>
      </button>

      {findShown && <BrowseDialog onClose={() => setFindShown(false)} />}
    </div>
  );
};

export default Actions;
