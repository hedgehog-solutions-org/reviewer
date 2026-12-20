import CheckIcon from '@components/icons/check';
import EyeOffIcon from '@components/icons/eye-off';
import QuestionIcon from '@components/icons/question';
import WavesIcon from '@components/icons/waves';
import { useIssues } from '@contexts/issues';
import { MarkKind } from '@domain/marked-text';
import ModKey from '@platform/mod-key';
import { useTranslator } from '@i18n/provider';
import { labelTip } from '@components/tooltip/tip';

const MarkButtons = () => {
  const i18n = useTranslator();

  const {
    currentMark, canMark, canWrap, dismiss, mark,
  } = useIssues();

  const unreadable = currentMark?.kind === MarkKind.Unreadable;
  const keys = (key: string) => ({ keys: ModKey.label(key) });

  return (
    <div className="panel__group">
      <button className="panel__button panel__button--dismiss" type="button" {...labelTip(unreadable ? i18n.t('dismissUnreadable') : i18n.t('dismissTitle', keys('D')))} disabled={!currentMark || unreadable} onClick={dismiss}>
        <CheckIcon className="panel__icon" />
      </button>
      <button className="panel__button panel__button--uncertain" type="button" {...labelTip(i18n.t('markUncertainTitle', keys('U')))} disabled={!canWrap} onClick={() => mark(MarkKind.Uncertain)}>
        <QuestionIcon className="panel__icon" />
      </button>
      <button className="panel__button panel__button--guess" type="button" {...labelTip(i18n.t('markGuessTitle', keys('G')))} disabled={!canWrap} onClick={() => mark(MarkKind.Guess)}>
        <WavesIcon className="panel__icon" />
      </button>
      <button className="panel__button panel__button--unreadable" type="button" {...labelTip(i18n.t('markUnreadableTitle', keys('R')))} disabled={!canMark} onClick={() => mark(MarkKind.Unreadable)}>
        <EyeOffIcon className="panel__icon" />
      </button>
    </div>
  );
};

export default MarkButtons;
