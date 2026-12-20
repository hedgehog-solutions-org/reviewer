import CheckIcon from '@components/icons/check';
import EyeOffIcon from '@components/icons/eye-off';
import QuestionIcon from '@components/icons/question';
import WavesIcon from '@components/icons/waves';
import { useIssues } from '@contexts/issues';
import { useReview } from '@contexts/review';
import Direction from '@domain/direction';
import { MarkKind } from '@domain/marked-text';
import ModKey from '@platform/mod-key';
import { useTranslator } from '@i18n/provider';
import { countedBooks } from '@models/issue-slots';
import { labelTip } from '@components/tooltip/tip';
import PanelModel from '../../models/panel-model';

const ICON = 'panel__button panel__button--icon';

const IssueButtons = () => {
  const i18n = useTranslator();
  const { books, bookIndex } = useReview();

  const {
    total, currentMark, canMark, canWrap, goto, dismiss, mark,
  } = useIssues();

  const none = PanelModel.folderIssues(countedBooks(books, bookIndex, total)) === 0;
  const unreadable = currentMark?.kind === MarkKind.Unreadable;
  const keys = (key: string) => ({ keys: ModKey.label(key) });

  return (
    <>
      <button className="panel__button panel__button--prev-issue" type="button" {...labelTip(i18n.t('issuePrev'))} disabled={none} onClick={() => goto(Direction.Back)}>
        ▲
      </button>
      <button className="panel__button panel__button--next-issue" type="button" {...labelTip(i18n.t('issueNext'))} disabled={none} onClick={() => goto(Direction.Forward)}>
        ▼
      </button>
      <button className={`${ICON} panel__button--dismiss`} type="button" {...labelTip(unreadable ? i18n.t('dismissUnreadable') : i18n.t('dismissTitle', keys('D')))} disabled={!currentMark || unreadable} onClick={dismiss}>
        <CheckIcon className="panel__icon" />
      </button>
      <button className={`${ICON} panel__button--uncertain`} type="button" {...labelTip(i18n.t('markUncertainTitle', keys('U')))} disabled={!canWrap} onClick={() => mark(MarkKind.Uncertain)}>
        <QuestionIcon className="panel__icon" />
      </button>
      <button className={`${ICON} panel__button--guess`} type="button" {...labelTip(i18n.t('markGuessTitle', keys('G')))} disabled={!canWrap} onClick={() => mark(MarkKind.Guess)}>
        <WavesIcon className="panel__icon" />
      </button>
      <button className={`${ICON} panel__button--unreadable`} type="button" {...labelTip(i18n.t('markUnreadableTitle', keys('R')))} disabled={!canMark} onClick={() => mark(MarkKind.Unreadable)}>
        <EyeOffIcon className="panel__icon" />
      </button>
    </>
  );
};

export default IssueButtons;
