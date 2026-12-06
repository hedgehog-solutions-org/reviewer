import type DetailsModel from '@models/details/details-model';
import {
  DetailsField, PartDetail, ScanSourceKey,
} from '@models/details/details-types';
import type { DetailsForm } from '@typings/details-context';
import type DetailsFormState from './details-form-state';
import {
  isScanSourceSlot, noteSlot, problemSlot, whereOf,
} from './details-slots';

const READ_ONLY: readonly (readonly [string, string])[] = [
  ['id', 'detailsAboutId'],
  ['spec', 'detailsAboutSpec'],
  ['createdAt', 'detailsAboutCreated'],
  ['updatedAt', 'detailsAboutUpdated'],
  ['generator', 'detailsAboutGenerator'],
];

const shown = (value: unknown): string => {
  if (value && typeof value === 'object') {
    return Object.values(value).map((part) => String(part)).join(' ');
  }

  return String(value);
};

const record = <K extends string>(keys: readonly K[], value: (key: K) => string) => (
  Object.fromEntries(keys.map((key) => [key, value(key)])) as Record<K, string>
);

const NO_FIELDS = record(Object.values(DetailsField), () => '');
const NO_SOURCE = record(Object.values(ScanSourceKey), () => '');

interface Said {
  readonly top: readonly string[];
  readonly problems: Readonly<Record<string, readonly string[]>>;
  readonly notes: Readonly<Record<string, string>>;
}

const said = (session: DetailsFormState, model: DetailsModel | null): Said => {
  const { i18n } = session;
  const problems: Record<string, string[]> = {};
  const top: string[] = [];

  const own = (model?.problems() ?? [])
    .filter((problem) => session.attempted || session.touched.has(whereOf(problem)));

  const authors = model?.authors.length ?? 0;
  const hasPart = (id: string) => model?.parts.some((part) => part.id === id) ?? false;

  [...own, ...session.refused].forEach((problem) => {
    const text = problem.check ? i18n.t(problem.check) : problem.text;
    const slot = problemSlot(problem, hasPart, authors);

    if (slot === null) {
      top.push(text);
    } else {
      problems[slot] = [...(problems[slot] ?? []), text];
    }
  });

  const notes: Record<string, string> = {};

  session.notes.forEach((note) => {
    const slot = noteSlot(note);

    if (slot !== null) {
      notes[slot] = i18n.t('detailsChangedOnDiskToo', { value: note.disk });
    }
  });

  return { top: [...top, ...session.notices], problems, notes };
};

const detailsSnapshot = (session: DetailsFormState): DetailsForm => {
  const { model, i18n } = session;

  const about = model ? READ_ONLY
    .filter(([key]) => model.readOnly[key] !== undefined)
    .map(([key, label]) => i18n.t(label, { value: shown(model.readOnly[key]) }))
    .join(' · ') : '';

  const scanSource = model
    ? record(Object.values(ScanSourceKey), (key) => model.scanSourceValue(key))
    : NO_SOURCE;

  const { top, problems, notes } = said(session, model);

  return {
    purpose: session.purpose,
    loading: session.loading,
    ready: model !== null,
    saving: session.saving,
    outdated: session.outdated,
    changed: model?.changed ?? false,
    asking: session.asking,
    about,
    values: model ? record(Object.values(DetailsField), (field) => model.value(field)) : NO_FIELDS,
    licenseChoice: session.licenseChoice,
    otherLicense: session.otherLicense,
    scanSource,
    scanSourceFilled: Object.values(scanSource).some((value) => value !== ''),
    authors: (model?.authors ?? []).map((author) => ({ ...author })),
    parts: (model?.parts ?? []).map((part) => ({
      id: part.id,
      values: record(Object.values(PartDetail), (key) => model?.partValue(part.id, key) ?? ''),
      fields: part.fields.map((field) => Object.values(field.label)[0] ?? field.key),
    })),
    message: session.message,
    notice: session.notice,
    top,
    problems,
    notes,
    scanSourceFlagged: [...Object.keys(problems), ...Object.keys(notes)].some(isScanSourceSlot),
    focus: session.focus,
  };
};

export default detailsSnapshot;
