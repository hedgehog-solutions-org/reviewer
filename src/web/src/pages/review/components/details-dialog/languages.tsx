import { fieldSlot, useDetails } from '@contexts/details';
import { useTranslator } from '@i18n/provider';
import { DetailsField } from '@models/details/details-model';
import { Field, TextInput } from './field';

const Languages = () => {
  const i18n = useTranslator();
  const { form, setField } = useDetails();
  const slot = fieldSlot(DetailsField.Language);

  return (
    <Field slot={slot} name={DetailsField.Language} label={i18n.t('detailsLabelLanguage')}>
      <TextInput
        slot={slot}
        placeholder="uk, ru"
        value={form?.values.language ?? ''}
        onValue={(value) => setField(DetailsField.Language, value)}
      />
    </Field>
  );
};

export default Languages;
