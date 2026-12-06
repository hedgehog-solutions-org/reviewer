import { useLayoutEffect, useState } from 'preact/hooks';
import { SCAN_SOURCE_SLOT, scanSlot, useDetails } from '@contexts/details';
import { useTranslator } from '@i18n/provider';
import { ScanSourceKey } from '@models/details/details-model';
import {
  Field, Problem, TextInput, useSaid,
} from './field';

const LABELS: Readonly<Record<ScanSourceKey, string>> = {
  [ScanSourceKey.Name]: 'detailsLabelScanName',
  [ScanSourceKey.Url]: 'detailsLabelScanUrl',
  [ScanSourceKey.IdPattern]: 'detailsLabelScanIdPattern',
  [ScanSourceKey.UrlTemplate]: 'detailsLabelScanUrlTemplate',
};

const PLACEHOLDERS: Readonly<Partial<Record<ScanSourceKey, string>>> = {
  [ScanSourceKey.Url]: 'https://',
  [ScanSourceKey.UrlTemplate]: 'https://…{id}…',
};

const ScanSource = () => {
  const i18n = useTranslator();
  const { form, setScanSource } = useDetails();
  const { problems } = useSaid(SCAN_SOURCE_SLOT);
  const [open, setOpen] = useState(form?.scanSourceFilled ?? false);
  const flagged = form?.scanSourceFlagged ?? false;
  const said = form?.problems;

  // WHY: what is said of the scan source is not left folded away, each time it is said.
  useLayoutEffect(() => {
    if (flagged) {
      setOpen(true);
    }
  }, [flagged, said]);

  return (
    <details
      className="details__section details__more"
      data-field="scanSource"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="details__heading details__summary">{i18n.t('detailsMore')}</summary>
      <p className="details__caption">{i18n.t('detailsScanSource')}</p>
      <div className="details__grid">
        {Object.values(ScanSourceKey).map((key) => (
          <Field key={key} slot={scanSlot(key)} name={`scanSource.${key}`} label={i18n.t(LABELS[key])}>
            <TextInput
              slot={scanSlot(key)}
              placeholder={PLACEHOLDERS[key]}
              value={form?.scanSource[key] ?? ''}
              onValue={(value) => setScanSource(key, value)}
            />
          </Field>
        ))}
      </div>
      <Problem lines={problems} />
    </details>
  );
};

export default ScanSource;
