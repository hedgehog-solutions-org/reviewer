import { useCommit } from '@contexts/commit';
import type { CommitSheet } from '@typings/commit-context';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';

const PushButton = ({ sheet }: { sheet: CommitSheet }) => {
  const i18n = useTranslator();
  const { push } = useCommit();
  const { count } = sheet;

  return (
    <button
      className="dialog__button dialog__button--primary commit__push"
      type="button"
      {...tip(i18n.t(sheet.conflicted ? 'commitPushConflicts' : 'commitPushTitle'))}
      disabled={!sheet.pushable}
      onClick={push}
    >
      {i18n.tc(count, 'commitPush', { n: String(count) })}
    </button>
  );
};

export default PushButton;
