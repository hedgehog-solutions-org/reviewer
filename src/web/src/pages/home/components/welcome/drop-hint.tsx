import { useDesktop } from '@contexts/app';
import { useTranslator } from '@i18n/provider';

const DropHint = () => {
  const i18n = useTranslator();
  const { isDesktop } = useDesktop();

  if (!isDesktop) {
    return null;
  }

  return <div className="welcome__drop-hint">{i18n.t('dropHint')}</div>;
};

export default DropHint;
