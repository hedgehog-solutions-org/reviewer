import { fieldSlot, useDetails } from '@contexts/details';
import { useTranslator } from '@i18n/provider';
import { DetailsField, LONG_TEXT_MAX } from '@models/details/details-model';
import { Field, TextInput, useSaid } from './field';

const Description = () => {
  const i18n = useTranslator();
  const { form, setField } = useDetails();
  const slot = fieldSlot(DetailsField.Description);
  const { problems } = useSaid(slot);

  return (
    <Field slot={slot} name={DetailsField.Description} label={i18n.t('detailsLabelDescription')} required wide>
      <textarea
        className="details__input details__input--long"
        rows={3}
        maxLength={LONG_TEXT_MAX}
        aria-invalid={problems ? 'true' : undefined}
        value={form?.values.description ?? ''}
        onInput={(event) => setField(DetailsField.Description, event.currentTarget.value)}
      />
    </Field>
  );
};

const TitlePlace = () => {
  const i18n = useTranslator();
  const { form, setField } = useDetails();

  const text = (field: DetailsField) => ({
    slot: fieldSlot(field),
    value: form?.values[field] ?? '',
    onValue: (value: string) => setField(field, value),
  });

  return (
    <>
      <Field slot={fieldSlot(DetailsField.Title)} name={DetailsField.Title} label={i18n.t('detailsLabelTitle')} required wide>
        <TextInput {...text(DetailsField.Title)} />
      </Field>
      <Description />
      <Field slot={fieldSlot(DetailsField.Place)} name={DetailsField.Place} label={i18n.t('detailsLabelPlace')} required>
        <TextInput {...text(DetailsField.Place)} />
      </Field>
    </>
  );
};

export default TitlePlace;
