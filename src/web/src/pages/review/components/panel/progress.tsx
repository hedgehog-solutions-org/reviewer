import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import PanelModel from '../../models/panel-model';

const RADIUS = 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

const Progress = () => {
  const i18n = useTranslator();
  const { entry } = useReview();
  const view = entry && PanelModel.progress(entry, i18n);

  const className = view?.complete
    ? 'panel__progress panel__progress--complete'
    : 'panel__progress';

  return (
    <span className={className} {...tip(i18n.t('progressTitle'))} hidden={!view}>
      <svg className="panel__ring" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle className="panel__ring-track" cx="8" cy="8" r={RADIUS} />
        <circle
          className="panel__ring-arc"
          cx="8"
          cy="8"
          r={RADIUS}
          transform="rotate(-90 8 8)"
          style={{ strokeDasharray: `${(view?.share ?? 0) * CIRCUMFERENCE} ${CIRCUMFERENCE}` }}
        />
      </svg>
      {view?.text}
    </span>
  );
};

export default Progress;
