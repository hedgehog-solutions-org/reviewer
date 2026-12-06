import { fieldSlot, useDetails } from '@contexts/details';
import { LICENSES } from '@domain/details';
import { useTranslator } from '@i18n/provider';
import { DetailsField } from '@models/details/details-model';
import { Field, TextInput, useSaid } from './field';

const Licence = () => {
  const i18n = useTranslator();
  const { form, setField, chooseLicense } = useDetails();
  const slot = fieldSlot(DetailsField.License);
  const { problems } = useSaid(slot);
  const choice = form?.licenseChoice ?? '';
  const urlSlot = fieldSlot(DetailsField.LicenseUrl);

  return (
    <>
      <Field slot={slot} name={DetailsField.License} label={i18n.t('detailsLabelLicense')} required>
        <span className="details__license">
          <select
            className="details__input details__select details__select--license"
            aria-invalid={problems ? 'true' : undefined}
            value={choice}
            onChange={(event) => chooseLicense(event.currentTarget.value)}
          >
            {LICENSES.map((license) => <option key={license} value={license}>{license}</option>)}
            <option value="">{i18n.t('detailsLicenseOther')}</option>
          </select>
          <TextInput
            slot={slot}
            className="details__input--license"
            placeholder="LicenseRef-…"
            title={i18n.t('detailsLicenseOtherTitle')}
            hidden={choice !== ''}
            value={form?.otherLicense ?? ''}
            onValue={(value) => setField(DetailsField.License, value)}
          />
        </span>
      </Field>
      <Field slot={urlSlot} name={DetailsField.LicenseUrl} label={i18n.t('detailsLabelLicenseUrl')}>
        <TextInput
          slot={urlSlot}
          placeholder="https://"
          value={form?.values.licenseUrl ?? ''}
          onValue={(value) => setField(DetailsField.LicenseUrl, value)}
        />
      </Field>
    </>
  );
};

export default Licence;
