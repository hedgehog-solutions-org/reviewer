import { useEffect, useRef } from 'preact/hooks';
import GearIcon from '@components/icons/gear';
import { useDetails } from '@contexts/details';
import { useReview } from '@contexts/review';
import { useSync } from '@contexts/sync';
import { useTranslator } from '@i18n/provider';
import { labelTip } from '@components/tooltip/tip';

const DetailsButton = () => {
  const i18n = useTranslator();
  const { document: open } = useReview();
  const { busy } = useSync();
  const { edit } = useDetails();
  const buttonRef = useRef<HTMLButtonElement>(null);
  // WHY: the button is disabled while the form is open, so the form cannot give the focus back.
  const returnRef = useRef(false);

  useEffect(() => {
    if (busy || !returnRef.current) {
      return;
    }

    returnRef.current = false;
    buttonRef.current?.focus();
  }, [busy]);

  return (
    <button
      ref={buttonRef}
      className="panel__button panel__button--icon panel__button--details"
      type="button"
      {...labelTip(i18n.t('detailsOpen'))}
      disabled={!open || busy}
      onClick={() => {
        returnRef.current = document.activeElement === buttonRef.current;
        edit();
      }}
    >
      <GearIcon className="panel__icon" />
    </button>
  );
};

export default DetailsButton;
