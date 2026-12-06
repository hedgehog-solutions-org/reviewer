import { useTranslator } from '@i18n/provider';
import Languages from './languages';
import Licence from './licence';
import TitlePlace from './title-place';
import Years from './years';

const BookSection = () => {
  const i18n = useTranslator();

  return (
    <section className="details__section">
      <h4 className="details__heading">{i18n.t('detailsSectionBook')}</h4>
      <div className="details__grid">
        <TitlePlace />
        <Languages />
        <Years />
        <Licence />
      </div>
    </section>
  );
};

export default BookSection;
