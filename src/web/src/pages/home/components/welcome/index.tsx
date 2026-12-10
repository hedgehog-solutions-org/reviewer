import Spinner from '@components/spinner';
import { useApp } from '@contexts/app';
import { useTranslator } from '@i18n/provider';
import HomeFoot from '../home-foot';
import Actions from './actions';
import DropHint from './drop-hint';

const Welcome = () => {
  const i18n = useTranslator();
  const { busy, error } = useApp();

  return (
    <main className="home__main welcome">
      <div className="welcome__centre">
        <div className="welcome__logo">
          <img className="welcome__logo-image welcome__logo-image--light" src="/assets/img/logo-ring-light.svg" alt="" />
          <img className="welcome__logo-image welcome__logo-image--dark" src="/assets/img/logo-ring-dark.svg" alt="" />
        </div>

        <div className="welcome__name wordmark wordmark--large">Reviewer</div>

        <div className="welcome__company">{i18n.t('company')}</div>

        <Actions />
        <DropHint />

        <div className="welcome__busy" role="status">
          {busy && (
            <span className="welcome__opening">
              <Spinner inline />
              {i18n.t('opening')}
            </span>
          )}
        </div>

        <div className="welcome__error" hidden={!error}>{error}</div>
      </div>
      <HomeFoot />
    </main>
  );
};

export default Welcome;
