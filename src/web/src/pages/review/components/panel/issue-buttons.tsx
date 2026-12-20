import ChevronDownIcon from '@components/icons/chevron-down';
import ChevronUpIcon from '@components/icons/chevron-up';
import { useIssues } from '@contexts/issues';
import { useReview } from '@contexts/review';
import Direction from '@domain/direction';
import { useTranslator } from '@i18n/provider';
import { countedBooks } from '@models/issue-slots';
import { labelTip } from '@components/tooltip/tip';
import PanelModel from '../../models/panel-model';

const IssueButtons = () => {
  const i18n = useTranslator();
  const { books, bookIndex } = useReview();
  const { total, goto } = useIssues();
  const none = PanelModel.folderIssues(countedBooks(books, bookIndex, total)) === 0;

  return (
    <div className="panel__group">
      <span className={total === 0 ? 'panel__count panel__count--none' : 'panel__count'}>
        {i18n.tn(total, 'issue')}
      </span>
      <button className="panel__button panel__button--prev-issue" type="button" {...labelTip(i18n.t('issuePrev'))} disabled={none} onClick={() => goto(Direction.Back)}>
        <ChevronUpIcon className="panel__icon" />
      </button>
      <button className="panel__button panel__button--next-issue" type="button" {...labelTip(i18n.t('issueNext'))} disabled={none} onClick={() => goto(Direction.Forward)}>
        <ChevronDownIcon className="panel__icon" />
      </button>
    </div>
  );
};

export default IssueButtons;
