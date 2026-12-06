import { fieldSlot, useDetails } from '@contexts/details';
import { useTranslator } from '@i18n/provider';
import { DetailsField } from '@models/details/details-model';
import { Field, TextInput } from './field';

const YEARS: readonly (readonly [DetailsField, string])[] = [
  [DetailsField.YearFrom, 'detailsLabelYearFrom'],
  [DetailsField.YearTo, 'detailsLabelYearTo'],
];

const Years = () => {
  const i18n = useTranslator();
  const { form, setField } = useDetails();

  return (
    <>
      {YEARS.map(([field, label]) => (
        <Field key={field} slot={fieldSlot(field)} name={field} label={i18n.t(label)} required>
          <TextInput
            slot={fieldSlot(field)}
            year
            value={form?.values[field] ?? ''}
            onValue={(value) => setField(field, value)}
          />
        </Field>
      ))}
    </>
  );
};

export default Years;
