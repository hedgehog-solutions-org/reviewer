import { useState } from 'preact/hooks';
import Dialog from '@components/dialog';
import { labelTip } from '@components/tooltip/tip';
import { SearchProvider, useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import FilterChips from './filter-chips';
import FilterPopovers from './filter-popovers';
import usePopoverAnchors, { FilterPopover } from './popover-anchors';
import SearchField from './search-field';
import SearchResults from './search-results';

interface Props {
  onClose(): void;
}

const Browse = ({ onClose }: Props) => {
  const i18n = useTranslator();
  const { busy, desktopNeeded, submit } = useSearch();
  const [open, setOpen] = useState<FilterPopover | null>(null);
  const anchors = usePopoverAnchors();
  const toggle = (popover: FilterPopover) => setOpen(open === popover ? null : popover);

  return (
    <Dialog
      title={i18n.t('browseTitle')}
      className="browse"
      boxClassName="browse__box"
      hideTitle
      mayCancel={!busy}
      onCancel={onClose}
    >
      <form
        className="browse__form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="browse__bar">
          <SearchField
            matchRef={anchors[FilterPopover.Match]}
            matchOpen={open === FilterPopover.Match}
            onMatch={() => toggle(FilterPopover.Match)}
          />

          <button
            className="browse__close"
            type="button"
            {...labelTip(i18n.t('close'))}
            disabled={busy}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <FilterChips open={open} anchors={anchors} onToggle={toggle} />
      </form>

      <SearchResults />
      <p className="browse__desktop" hidden={!desktopNeeded}>{i18n.t('downloadDesktop')}</p>
      {open && <FilterPopovers open={open} anchors={anchors} onClose={() => setOpen(null)} />}
    </Dialog>
  );
};

const BrowseDialog = ({ onClose }: Props) => (
  <SearchProvider><Browse onClose={onClose} /></SearchProvider>
);

export default BrowseDialog;
