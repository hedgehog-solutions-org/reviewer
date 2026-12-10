import { useRef } from 'preact/hooks';
import Dialog, { Box } from '@components/dialog';
import Skeleton from '@components/skeleton';
import Spinner from '@components/spinner';
import { DetailsPurpose, useDetails } from '@contexts/details';
import type { DetailsForm } from '@typings/details-context';
import { useTranslator } from '@i18n/provider';
import Archive from './archive';
import Authors from './authors';
import BookSection from './book-section';
import DiscardQuestion from './discard-question';
import ItemLine from './item-line';
import Parts from './parts';
import ScanSource from './scan-source';
import Top from './top';
import useDetailsFocus from './use-details-focus';

// WHY: as many fields as fill the form's box, which the form itself fills when it comes.
const FIELD_ROWS = 24;

const saveLabel = (form: DetailsForm): string => {
  if (form.saving) {
    return 'detailsSaving';
  }

  return form.purpose === DetailsPurpose.Publishing ? 'detailsContinue' : 'detailsSave';
};

const DetailsBox = ({ form }: { form: DetailsForm }) => {
  const i18n = useTranslator();

  const {
    save, cancel, discard,
  } = useDetails();

  const bodyRef = useRef<HTMLDivElement>(null);
  useDetailsFocus(form, bodyRef);

  const {
    purpose, saving, outdated, ready, changed, asking, loading,
  } = form;

  const publishing = purpose === DetailsPurpose.Publishing;

  return (
    <Dialog
      title={i18n.t(publishing ? 'detailsPublishingTitle' : 'detailsTitle')}
      className={saving ? 'details details--busy' : 'details'}
      boxClassName="details__box"
      titleClassName="details__title"
      as={Box.Form}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      onEscape={cancel}
      onCancel={discard}
    >
      <ItemLine shown={!publishing} />
      <p className="details__about" hidden={!ready}>{form.about}</p>
      <Top />
      <div ref={bodyRef} className="details__body" inert={saving}>
        {loading && (
          <Skeleton
            label={i18n.t('detailsLoading')}
            rows={FIELD_ROWS}
            block
            className="details__skeleton"
          />
        )}
        {ready && (
          <>
            <BookSection />
            <Archive />
            <Authors />
            <Parts />
            <ScanSource />
          </>
        )}
      </div>
      <DiscardQuestion />
      <div className="dialog__buttons details__buttons">
        <button
          className="dialog__button details__cancel"
          type="button"
          hidden={asking}
          disabled={saving}
          onClick={cancel}
        >
          {i18n.t('cancel')}
        </button>
        <button
          className="dialog__button dialog__button--primary details__save"
          type="submit"
          hidden={asking}
          disabled={saving || outdated || !ready || (!publishing && !changed)}
        >
          {saving && <Spinner inline />}
          {i18n.t(saveLabel(form))}
        </button>
      </div>
    </Dialog>
  );
};

const DetailsDialog = () => {
  const { form } = useDetails();

  return form ? <DetailsBox form={form} /> : null;
};

export default DetailsDialog;
