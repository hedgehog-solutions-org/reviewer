import { partSlot, useDetails } from '@contexts/details';
import type { DetailsPartView } from '@typings/details-context';
import { useTranslator } from '@i18n/provider';
import { PartDetail } from '@models/details/details-model';
import {
  Field, Problem, TextInput, useSaid,
} from './field';

const PART_LABELS: Readonly<Record<PartDetail, string>> = {
  [PartDetail.Title]: 'detailsLabelTitle',
  [PartDetail.Place]: 'detailsLabelPlace',
  [PartDetail.YearFrom]: 'detailsLabelYearFrom',
  [PartDetail.YearTo]: 'detailsLabelYearTo',
};

const PART_INPUT_CLASSES: Readonly<Record<PartDetail, string>> = {
  [PartDetail.Title]: 'details__input--part-title',
  [PartDetail.Place]: 'details__input--part-place',
  [PartDetail.YearFrom]: 'details__input--part-year-from',
  [PartDetail.YearTo]: 'details__input--part-year-to',
};

const PartRow = ({ part, bookPlace }: { part: DetailsPartView; bookPlace: string }) => {
  const i18n = useTranslator();
  const { setPart } = useDetails();
  const { problems } = useSaid(partSlot(part.id));

  return (
    <li className={problems ? 'details__part details__part--invalid' : 'details__part'} data-part={part.id}>
      <div className="details__grid details__grid--part">
        {Object.values(PartDetail).map((key) => (
          <Field
            key={key}
            slot={partSlot(part.id, key)}
            label={i18n.t(PART_LABELS[key])}
            required={key === PartDetail.Title}
          >
            <TextInput
              slot={partSlot(part.id, key)}
              className={PART_INPUT_CLASSES[key]}
              year={key === PartDetail.YearFrom || key === PartDetail.YearTo}
              placeholder={key === PartDetail.Place
                ? bookPlace || i18n.t('detailsPartPlaceBook') : undefined}
              value={part.values[key]}
              onValue={(value) => setPart(part.id, key, value)}
            />
          </Field>
        ))}
      </div>
      <Problem lines={problems} />
      <p className="details__part-fields">
        {part.fields.length > 0
          ? i18n.t('detailsPartFields', { fields: part.fields.join(', ') })
          : i18n.t('detailsPartNoFields')}
      </p>
    </li>
  );
};

const Parts = () => {
  const i18n = useTranslator();
  const { form } = useDetails();

  return (
    <section className="details__section">
      <h4 className="details__heading">{i18n.t('detailsSectionParts')}</h4>
      <ol className="details__parts">
        {form?.parts.map((part) => (
          <PartRow key={part.id} part={part} bookPlace={form.values.place} />
        ))}
      </ol>
    </section>
  );
};

export default Parts;
