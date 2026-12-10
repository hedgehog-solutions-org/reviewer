import { useState } from 'preact/hooks';
import useAliveRef from '@hooks/use-alive-ref';
import { useTimer } from '@hooks/use-timer';
import { useTranslator } from '@i18n/provider';
import AccountText from '@models/search/account-text';
import copyText from '@platform/clipboard';
import { tip } from '../tooltip/tip';

const COPIED_MS = 1500;

interface Props {
  email: string;
  className?: string;
  label?: string;
  tabIndex?: number;
}

const EmailChip = ({
  email, className, label, tabIndex,
}: Props) => {
  const i18n = useTranslator();
  const timer = useTimer();
  const [copied, setCopied] = useState(false);
  const aliveRef = useAliveRef();

  const copy = () => {
    copyText(email).then((done) => {
      if (!done || !aliveRef.current) {
        return;
      }

      setCopied(true);
      timer.set(COPIED_MS, () => setCopied(false));
    });
  };

  return (
    <button
      type="button"
      className={className ? `email-chip ${className}` : 'email-chip'}
      aria-label={label}
      tabIndex={tabIndex}
      {...tip(copied ? i18n.t('lineCopied') : email)}
      onClick={copy}
    >
      {AccountText.short(email)}
    </button>
  );
};

export default EmailChip;
