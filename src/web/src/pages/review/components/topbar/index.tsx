import ChevronRightIcon from '@components/icons/chevron-right';
import FolderIcon from '@components/icons/folder';
import RepositoryMessagesBell from '@components/repository-messages-bell';
import { useApp } from '@contexts/app';
import { useRepositoryMessages } from '@contexts/repository-messages';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import BookSwitcher from '../book-switcher';
import RepositoryBar from '../repository-bar';
import DetailsButton from './details-button';

const Topbar = () => {
  const i18n = useTranslator();
  const { state, backToFolders } = useApp();
  const { locked } = useReview();
  const { rows } = useRepositoryMessages();

  return (
    <header className="review__topbar topbar">
      <button
        className="topbar__back"
        type="button"
        {...tip(i18n.t('backTitle'))}
        disabled={locked}
        // WHY: the value being edited keeps the focus, so leaving can save it first.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => backToFolders()}
      >
        {i18n.t('back')}
      </button>
      <img className="topbar__logo" src="/assets/img/logo.svg" alt="" />
      <span className="topbar__name wordmark wordmark--small">Reviewer</span>
      <span className="topbar__dot" aria-hidden="true">·</span>
      <span className="topbar__folder" {...tip(state.folder)}>
        <FolderIcon className="topbar__folder-icon" />
        <span className="topbar__folder-name">{state.name ?? ''}</span>
      </span>
      <span className="topbar__trail">
        <ChevronRightIcon className="topbar__separator" />
        <BookSwitcher />
        <DetailsButton />
      </span>
      <RepositoryBar />
      <RepositoryMessagesBell className="topbar__messages" hidden={rows.length === 0} />
    </header>
  );
};

export default Topbar;
