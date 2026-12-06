import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import PanelModel from '../../models/panel-model';

const Progress = () => {
  const i18n = useTranslator();
  const { entry } = useReview();
  const view = entry && PanelModel.progress(entry, i18n);

  const className = view?.complete
    ? 'panel__progress panel__progress--complete'
    : 'panel__progress';

  return (
    <span className={className} title={i18n.t('progressTitle')} hidden={!view}>
      {view?.text}
    </span>
  );
};

export default Progress;
