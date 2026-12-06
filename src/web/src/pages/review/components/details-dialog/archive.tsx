import { fieldSlot, useDetails } from '@contexts/details';
import { useTranslator } from '@i18n/provider';
import { DetailsField } from '@models/details/details-model';
import { Field, TextInput } from './field';

const ARCHIVE: readonly (readonly [DetailsField, string])[] = [
  [DetailsField.ArchiveName, 'detailsLabelArchive'],
  [DetailsField.Fonds, 'detailsLabelFonds'],
  [DetailsField.Inventory, 'detailsLabelInventory'],
  [DetailsField.File, 'detailsLabelFile'],
];

const Archive = () => {
  const i18n = useTranslator();
  const { form, setField } = useDetails();

  return (
    <section className="details__section">
      <h4 className="details__heading">{i18n.t('detailsSectionArchive')}</h4>
      <div className="details__grid details__grid--three">
        {ARCHIVE.map(([field, label]) => (
          <Field
            key={field}
            slot={fieldSlot(field)}
            name={field}
            label={i18n.t(label)}
            wide={field === DetailsField.ArchiveName}
          >
            <TextInput
              slot={fieldSlot(field)}
              value={form?.values[field] ?? ''}
              onValue={(value) => setField(field, value)}
            />
          </Field>
        ))}
      </div>
    </section>
  );
};

export default Archive;
