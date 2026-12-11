import { act, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { RawAnswer } from '@api/answer';
import dialogStack from '@hooks/dialog-stack';
import { DetailsField } from '@models/details/details-model';
import DetailsDialog from '@pages/review/components/details-dialog';
import { details, onDisk } from '../../../../support/book-details';
import deferred from '../../../../support/deferred';
import { fieldOf, inputOf } from '../../../../support/details-fields';
import { getElement, queryElement } from '../../../../support/elements';
import { ok } from '../../../../support/fake-http';
import mountDetails, {
  type DetailsMount, READ, SAVE, dialog, sent,
} from '../../../../support/mount-details';
import { linked } from '../../../../support/sync-views';
import { t } from '../../../../support/words';

const BOOK = details();
const ON_DISK_TITLE = 'Інша';
const TYPED_TITLE = 'Нова';
const SECOND_PROBLEM = 'something else';
const NAMED_PROBLEM = 'place: too odd';
const SCAN_PROBLEM = 'scanSource: bad';
const PART_FIELD_LABEL = 'Ім’я';
const SCAN_SOURCE_NAME = 'FS';
const WRITER = 'Ivan P.';

const mount = (options: DetailsMount = {}) => mountDetails(<DetailsDialog />, options);
const inDialog = (selector: string) => getElement(selector, dialog());
const save = () => inDialog('.details__save');
const title = () => inputOf(DetailsField.Title);
const file = () => inputOf(DetailsField.File);

const opened = async (options: DetailsMount = {}) => {
  const mounted = await mount(options);
  await waitFor(() => expect(title()).toHaveFocus());

  return mounted;
};

const FIELD_LABELS: readonly (readonly [DetailsField | string, string])[] = [
  [DetailsField.Title, 'detailsLabelTitle'],
  [DetailsField.Place, 'detailsLabelPlace'],
  [DetailsField.Description, 'detailsLabelDescription'],
  [DetailsField.ArchiveName, 'detailsLabelArchive'],
  [DetailsField.Fonds, 'detailsLabelFonds'],
  [DetailsField.Inventory, 'detailsLabelInventory'],
  [DetailsField.File, 'detailsLabelFile'],
  [DetailsField.YearFrom, 'detailsLabelYearFrom'],
  [DetailsField.YearTo, 'detailsLabelYearTo'],
  [DetailsField.Language, 'detailsLabelLanguage'],
  [DetailsField.LicenseUrl, 'detailsLabelLicenseUrl'],
  ['scanSource.name', 'detailsLabelScanName'],
  ['scanSource.url', 'detailsLabelScanUrl'],
  ['scanSource.idPattern', 'detailsLabelScanIdPattern'],
  ['scanSource.urlTemplate', 'detailsLabelScanUrlTemplate'],
];

const conflict: RawAnswer = { status: 409, payload: { error: 'book file changed on disk' } };

describe('<DetailsDialog>', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('opening', () => {
    it('shows the book\'s details, the focus on its title, and the keys the form never writes as text', async () => {
      await opened();
      const { readOnly } = BOOK;
      expect(getElement('.details__title', dialog()).textContent).toBe(t('detailsTitle'));
      expect(title()).toHaveValue(BOOK.header.title);
      expect(inputOf(DetailsField.Fonds)).toHaveValue(BOOK.header.archive?.fonds);
      expect(inputOf(DetailsField.Language)).toHaveValue(BOOK.header.language?.join(', '));

      expect(getElement('.details__about', dialog()).textContent).toBe([
        t('detailsAboutId', { value: String(readOnly.id) }),
        t('detailsAboutSpec', { value: String(readOnly.spec) }),
        t('detailsAboutCreated', { value: String(readOnly.createdAt) }),
        t('detailsAboutUpdated', { value: String(readOnly.updatedAt) }),
      ].join(' · '));
    });

    it('names the dialog, and each of its fields by its label', async () => {
      await opened();
      expect(dialog()).toHaveAccessibleName(t('detailsTitle'));

      FIELD_LABELS.forEach(([field, label]) => {
        expect(getElement('.details__input', fieldOf(field))).toHaveAccessibleName(t(label));
      });

      expect(getElement('.details__select--license', dialog())).toHaveAccessibleName(t('detailsLabelLicense'));
      expect(save()).toHaveAccessibleName(t('detailsSave'));
      expect(inDialog('.details__cancel')).toHaveAccessibleName(t('cancel'));
    });

    it('says Loading over the shape of its fields, and shows no field, while the details are being read', async () => {
      const late = deferred<RawAnswer>();
      await mount({ routes: { [READ]: () => late.promise } });
      const skeleton = getElement('.details__skeleton', dialog());
      await waitFor(() => expect(getElement('.skeleton__label', skeleton).textContent).toBe(t('detailsLoading')));
      expect(skeleton).toHaveAttribute('role', 'status');
      expect(skeleton.closest('[aria-busy="true"]')).toBeNull();
      expect(queryElement('.details__input', dialog())).toBeNull();
      expect(save()).toBeDisabled();
      late.resolve(ok(details()));
      await waitFor(() => expect(title()).toHaveFocus());
      expect(queryElement('.skeleton', dialog())).toBeNull();
    });

    it('says before publishing that the details are checked, with Continue offered at once', async () => {
      await opened({ opener: 'publish' });
      expect(getElement('.details__title', dialog()).textContent).toBe(t('detailsPublishingTitle'));
      expect(save().textContent).toBe(t('detailsContinue'));
      expect(save()).toBeEnabled();
    });

    it('offers Save once something is changed', async () => {
      const { user } = await opened();
      expect(save().textContent).toBe(t('detailsSave'));
      expect(save()).toBeDisabled();
      await user.type(file(), '5');
      expect(save()).toBeEnabled();
    });
  });

  describe('what the form says of the values', () => {
    it('says a problem beside the field typed into, which is marked so', async () => {
      const { user } = await opened();
      await user.clear(title());
      const field = fieldOf(DetailsField.Title);
      expect(field).toHaveClass('details__field--invalid');
      expect(getElement('.details__problem', field).textContent).toBe(t('detailsRequired'));
      expect(getElement('.details__problem', field)).toHaveAttribute('role', 'alert');
      expect(title()).toHaveAttribute('aria-invalid', 'true');
    });

    it('a year that is not a whole number cannot be saved', async () => {
      const { user, http } = await opened();
      await user.clear(inputOf(DetailsField.YearFrom));
      await user.type(inputOf(DetailsField.YearFrom), 'abc');
      await user.click(file());
      await user.click(save());
      expect(getElement('.details__message', dialog()).textContent).toBe(t('detailsFix'));
      expect(getElement('.details__message', dialog())).toBeVisible();
      expect(inputOf(DetailsField.YearFrom)).toHaveFocus();
      expect(sent(http)).toEqual([]);
    });

    it('Enter in a field saves the details', async () => {
      const { user, http } = await opened({ routes: { [SAVE]: ok({ version: 'v2' }) } });
      await user.type(file(), '5{Enter}');
      await waitFor(() => expect(queryElement('.dialog.details')).toBeNull());
      expect(sent(http)).toHaveLength(1);
    });

    it('says a refusal of the validator beside what it names, the rest at the top', async () => {
      const refusal = { error: 'invalid', problems: [NAMED_PROBLEM, SECOND_PROBLEM] };
      const { user } = await opened({ routes: { [SAVE]: { status: 422, payload: refusal } } });
      await user.type(file(), '5');
      await user.click(save());
      await waitFor(() => expect(getElement('.details__message', dialog()).textContent).toBe(t('detailsInvalid')));
      const place = fieldOf(DetailsField.Place);
      expect(getElement('.details__problem', place).textContent).toBe(NAMED_PROBLEM);
      expect(getElement('.details__top-problem', dialog()).textContent).toBe(SECOND_PROBLEM);
      expect(inputOf(DetailsField.Place)).toHaveFocus();
    });
  });

  describe('saving', () => {
    it('nothing can be typed or cancelled while the details are being saved', async () => {
      const late = deferred<RawAnswer>();
      const { user } = await opened({ routes: { [SAVE]: () => late.promise } });
      await user.type(file(), '5');
      await user.click(save());
      await waitFor(() => expect(save().textContent).toBe(t('detailsSaving')));
      expect(save()).toBeDisabled();
      expect(getElement('.spinner', save())).toHaveAttribute('aria-hidden', 'true');
      expect(inDialog('.details__cancel')).toBeDisabled();
      expect(inDialog('.details__body')).toHaveAttribute('inert');
      expect(inDialog('.details__add-author')).toBeDisabled();
      late.resolve(ok({ version: 'v2' }));
      await waitFor(() => expect(queryElement('.dialog.details')).toBeNull());
    });

    it('a file changed on disk offers Reload, focused, which keeps what was typed', async () => {
      let reads = 0;

      const { user, http } = await opened({
        routes: {
          [SAVE]: conflict,
          [READ]: () => {
            reads += 1;

            return ok(reads === 1 ? details() : onDisk({ title: ON_DISK_TITLE }));
          },
        },
      });

      await user.clear(title());
      await user.type(title(), TYPED_TITLE);
      await user.click(save());
      await waitFor(() => expect(inDialog('.details__reload')).toHaveFocus());
      expect(inDialog('.details__reload')).toHaveAccessibleName(t('detailsReload'));
      expect(save()).toBeDisabled();
      await user.click(inDialog('.details__reload'));
      await waitFor(() => expect(title()).toHaveFocus());
      expect(title()).toHaveValue(TYPED_TITLE);
      const note = getElement('.details__note', fieldOf(DetailsField.Title));
      expect(note.textContent).toBe(t('detailsChangedOnDiskToo', { value: ON_DISK_TITLE }));
      expect(note).toBeVisible();
      expect(inDialog('.details__top')).toHaveClass('details__top--notice');
      expect(http.calls.filter((call) => `${call.method} ${call.path}` === READ)).toHaveLength(2);
    });
  });

  describe('leaving', () => {
    it('Escape closes the form at once when nothing was changed', async () => {
      const { user } = await opened();
      await user.keyboard('{Escape}');
      expect(queryElement('.dialog.details')).toBeNull();
    });

    it('Escape with changes asks to discard them, and Escape again keeps editing where it was', async () => {
      const { user } = await opened();
      await user.type(file(), '5');
      await user.keyboard('{Escape}');
      expect(getElement('.details__discard-question', dialog()).textContent).toBe(t('detailsDiscardQuestion'));
      expect(getElement('.details__discard', dialog())).toBeVisible();
      expect(inDialog('.details__keep')).toHaveFocus();
      expect(inDialog('.details__keep')).toHaveAccessibleName(t('detailsKeep'));
      expect(inDialog('.details__discard-button')).toHaveAccessibleName(t('detailsDiscard'));
      expect(save()).not.toBeVisible();
      await user.keyboard('{Escape}');
      expect(getElement('.details__discard', dialog())).not.toBeVisible();
      expect(file()).toHaveFocus();
    });

    it('Cancel with changes asks too, Keep editing goes back to the form, and Discard closes the form unsaved', async () => {
      const { user, http } = await opened();
      await user.type(file(), '5');
      await user.click(inDialog('.details__cancel'));
      expect(getElement('.details__discard', dialog())).toBeVisible();
      await user.click(inDialog('.details__keep'));
      expect(getElement('.details__discard', dialog())).not.toBeVisible();
      expect(save()).toBeVisible();
      await user.click(inDialog('.details__cancel'));
      await user.click(inDialog('.details__discard-button'));
      expect(queryElement('.dialog.details')).toBeNull();
      expect(sent(http)).toEqual([]);
    });

    it('leaving the page with changes closes the form without asking, as cancelled', async () => {
      const { user, http } = await opened();
      await user.type(file(), '5');
      act(() => dialogStack.cancelAll());
      expect(queryElement('.dialog.details')).toBeNull();
      expect(sent(http)).toEqual([]);
    });
  });

  describe('the parts and the scan source', () => {
    it('a part\'s place shows the book\'s place when it has none', async () => {
      await opened();
      const births = getElement('[data-part="births"]', dialog());
      expect(getElement('.details__input--part-place', births)).toHaveAttribute('placeholder', BOOK.header.place);
      expect(getElement('.details__input--part-title', births)).toHaveAccessibleName(t('detailsLabelTitle'));
      expect(getElement('.details__input--part-place', births)).toHaveAccessibleName(t('detailsLabelPlace'));
      expect(getElement('.details__input--part-year-from', births)).toHaveAccessibleName(t('detailsLabelYearFrom'));
      expect(getElement('.details__input--part-year-to', births)).toHaveAccessibleName(t('detailsLabelYearTo'));
      expect(getElement('.details__part-fields', births).textContent).toBe(t('detailsPartFields', { fields: PART_FIELD_LABEL }));
    });

    it('keeps the scan source under More, open when the book has one', async () => {
      await opened({
        read: details({ header: { ...details().header, scanSource: { name: SCAN_SOURCE_NAME } } }),
      });

      const more = getElement('.details__more', dialog());
      expect(more).toHaveAttribute('open');
      expect(inputOf('scanSource.name', more)).toHaveValue(SCAN_SOURCE_NAME);
    });

    it('opens More to show what was refused there', async () => {
      const refusal = { error: 'invalid', problems: [SCAN_PROBLEM] };
      const { user } = await opened({ routes: { [SAVE]: { status: 422, payload: refusal } } });
      expect(getElement('.details__more', dialog())).not.toHaveAttribute('open');
      await user.type(file(), '5');
      await user.click(save());
      await waitFor(() => expect(getElement('.details__more > .details__problem', dialog()).textContent).toBe(SCAN_PROBLEM));
      expect(getElement('.details__more', dialog())).toHaveAttribute('open');
    });
  });

  describe('the description\'s last line', () => {
    const view = linked({
      written: {
        records: {},
        parts: {},
        description: {
          at: '2026-11-27T10:00:00Z', action: 'changed', by: WRITER, email: 'ivan@example.org',
        },
      },
      changedHere: { records: [], parts: [], description: true },
    });

    it('is shown under the title of a book of a repository, in the colour of a change made here', async () => {
      await opened({ view });
      const line = getElement('.details__written', dialog());
      expect(line).toBeVisible();
      expect(line).toHaveClass('details__written--changed');
      expect(getElement('.details__last', line).textContent).toContain(WRITER);
    });

    it('is not shown before publishing', async () => {
      await opened({ view, opener: 'publish' });
      expect(getElement('.details__written', dialog())).not.toBeVisible();
    });
  });
});
