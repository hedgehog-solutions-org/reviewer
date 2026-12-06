import type {
  BookDetails, DetailsAuthor, DetailsChange, DetailsHeader, DetailsPart, DetailsScanSource,
  PartDetails,
} from '@domain/details';
import type { Archive } from '@domain/repository';
import placeProblems from './details-problem-place';
import { rebaseState } from './details-rebase';
import {
  ARCHIVE, AUTHOR_KEYS, type AuthorRow, AuthorKey, BOOK_TEXT, DetailsCheck, type DetailsNote,
  DetailsField, type DetailsProblem, type DetailsState, PART_KEYS, PartDetail, type PartRow,
  SCAN_SOURCE_KEYS, ScanSourceKey, type Snapshot, TOP, type Where,
} from './details-types';

export {
  AuthorKey, DetailsCheck, DetailsField, PartDetail, ScanSourceKey,
} from './details-types';
export type { AuthorRow, DetailsNote, DetailsProblem } from './details-types';

export interface Rebased {
  readonly model: DetailsModel;
  readonly notes: readonly DetailsNote[];
  readonly authorsKept: boolean;
  readonly lostParts: readonly string[];
}

// WHY: these patterns and words mirror the Python validator (tools/validate.py).
const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const YEAR = /^\d+$/;
const LICENSE_REF = 'LicenseRef-';

// WHY: the local server (domain/details.py) refuses other control characters and longer texts.
const CONTROLS_ALLOWED: readonly string[] = ['\t', '\n', '\r'];
export const TEXT_MAX = 2000;
export const LONG_TEXT_MAX = 20000;

class DetailsModel {
  private readonly text = new Map<DetailsField, string>();

  private readonly source: Record<ScanSourceKey, string>;

  private readonly rows: AuthorRow[];

  private readonly partRows: Map<string, PartRow>;

  private readonly initial: string;

  private readonly start: Snapshot;

  private reshaped = false;

  constructor(private readonly details: BookDetails) {
    const { header } = details;

    BOOK_TEXT.forEach((field) => {
      this.text.set(field, DetailsModel.shown(header[field as keyof DetailsHeader]));
    });

    this.text.set(DetailsField.Language, (header.language ?? []).join(', '));

    ARCHIVE.forEach(([field, key]) => {
      this.text.set(field, DetailsModel.shown(header.archive?.[key]));
    });

    const source = header.scanSource;

    this.source = {
      [ScanSourceKey.Name]: DetailsModel.shown(source?.name),
      [ScanSourceKey.Url]: DetailsModel.shown(source?.url),
      [ScanSourceKey.IdPattern]: DetailsModel.shown(source?.idPattern),
      [ScanSourceKey.UrlTemplate]: DetailsModel.shown(source?.urlTemplate),
    };

    const credited = new Set(details.credited);

    this.rows = (header.authors ?? []).map((author, index) => ({
      name: DetailsModel.shown(author.name),
      email: DetailsModel.shown(author.email),
      url: DetailsModel.shown(author.url),
      role: DetailsModel.shown(author.role),
      credited: credited.has(index),
    }));

    this.partRows = new Map(details.parts.map((part) => [part.id, {
      [PartDetail.Title]: DetailsModel.shown(part.title),
      [PartDetail.Place]: DetailsModel.shown(part.place),
      [PartDetail.YearFrom]: DetailsModel.shown(part.yearFrom),
      [PartDetail.YearTo]: DetailsModel.shown(part.yearTo),
    }]));

    this.initial = JSON.stringify(this.change(''));

    this.start = {
      text: new Map(this.text),
      source: { ...this.source },
      rows: this.rows.map((row) => ({ ...row })),
      parts: new Map([...this.partRows].map(([id, row]) => [id, { ...row }])),
    };
  }

  get changed(): boolean {
    return JSON.stringify(this.change('')) !== this.initial;
  }

  get authors(): readonly Readonly<AuthorRow>[] {
    return this.rows;
  }

  get parts(): readonly DetailsPart[] {
    return this.details.parts;
  }

  get readOnly(): Readonly<Record<string, unknown>> {
    return this.details.readOnly;
  }

  value(field: DetailsField): string {
    return this.text.get(field) ?? '';
  }

  partValue(part: string, key: PartDetail): string {
    return this.partRows.get(part)?.[key] ?? '';
  }

  scanSourceValue(key: ScanSourceKey): string {
    return this.source[key];
  }

  set(field: DetailsField, value: string): void {
    if (field === DetailsField.Authors || field === DetailsField.ScanSource) {
      return;
    }

    this.text.set(field, value);
  }

  setPart(part: string, key: PartDetail, value: string): void {
    const row = this.partRows.get(part);

    if (row) {
      row[key] = value;
    }
  }

  setScanSource(key: ScanSourceKey, value: string): void {
    this.source[key] = value;
  }

  addAuthor(): void {
    this.rows.push({
      name: '', email: '', url: '', role: '', credited: false,
    });

    this.reshaped = true;
  }

  removeAuthor(index: number): void {
    if (!this.rows[index] || this.isCredited(index)) {
      return;
    }

    this.rows.splice(index, 1);
    this.reshaped = true;
  }

  moveAuthorUp(index: number): void {
    const author = this.rows[index];
    const above = this.rows[index - 1];

    if (!author || !above) {
      return;
    }

    this.rows[index - 1] = author;
    this.rows[index] = above;
    this.reshaped = true;
  }

  setAuthor(index: number, key: AuthorKey, value: string): void {
    const author = this.rows[index];

    if (!author || (key === AuthorKey.Email && author.credited)) {
      return;
    }

    author[key] = value;
  }

  isCredited(index: number): boolean {
    return this.rows[index]?.credited ?? false;
  }

  problems(): DetailsProblem[] {
    const problems: DetailsProblem[] = [];

    const add = (check: DetailsCheck, where: Partial<Where>): void => {
      problems.push({
        ...TOP, ...where, check, text: '',
      });
    };

    const filled = (text: string): boolean => text.trim() !== '';

    [DetailsField.Title, DetailsField.Place, DetailsField.Description].forEach((field) => {
      if (!filled(this.value(field))) {
        add(DetailsCheck.Required, { field });
      }
    });

    const archive = ARCHIVE.some(([field]) => filled(this.value(field)));

    if (archive && !filled(this.value(DetailsField.ArchiveName))) {
      add(DetailsCheck.ArchiveName, { field: DetailsField.ArchiveName });
    }

    const years = this.yearProblems();
    years.forEach(([check, field]) => add(check, { field }));
    const tags = this.languages();

    if (tags.some((tag) => !LANGUAGE_TAG.test(tag)) || new Set(tags).size !== tags.length) {
      add(DetailsCheck.Language, { field: DetailsField.Language });
    }

    if (this.rows.length === 0) {
      add(DetailsCheck.NoAuthors, { field: DetailsField.Authors });
    }

    this.rows.forEach((author, index) => {
      const where = { field: DetailsField.Authors, author: index };

      if (!filled(author.name)) {
        add(DetailsCheck.AuthorName, where);
      }

      if (!EMAIL.test(author.email)) {
        add(DetailsCheck.AuthorEmail, where);
      }
    });

    const license = this.value(DetailsField.License).trim();

    if (!license) {
      add(DetailsCheck.Required, { field: DetailsField.License });
    }

    if (license.startsWith(LICENSE_REF) && !filled(this.value(DetailsField.LicenseUrl))) {
      add(DetailsCheck.LicenseUrl, { field: DetailsField.LicenseUrl });
    }

    const source = Object.values(this.source).some(filled);

    if (source && !filled(this.source[ScanSourceKey.Name])) {
      add(DetailsCheck.ScanSourceName, { field: DetailsField.ScanSource });
    }

    this.partRows.forEach((row, part) => {
      if (!filled(row[PartDetail.Title])) {
        add(DetailsCheck.Required, { part });
      }

      const check = this.partYearsProblem(row, years.length === 0);

      if (check) {
        add(check, { part });
      }
    });

    this.writable(add);

    return problems;
  }

  private writable(add: (check: DetailsCheck, where: Partial<Where>) => void): void {
    const said = new Set<string>();

    const check = (text: string, where: Partial<Where>, limit = TEXT_MAX): void => {
      const found = DetailsModel.unwritable(text, limit);
      const key = `${JSON.stringify(where)} ${found ?? ''}`;

      if (!found || said.has(key)) {
        return;
      }

      said.add(key);
      add(found, where);
    };

    const fields = [...BOOK_TEXT, DetailsField.Language, ...ARCHIVE.map(([field]) => field)]
      .filter((field) => field !== DetailsField.YearFrom && field !== DetailsField.YearTo);

    fields.forEach((field) => {
      const limit = field === DetailsField.Description ? LONG_TEXT_MAX : TEXT_MAX;
      check(this.value(field), { field }, limit);
    });

    SCAN_SOURCE_KEYS.forEach((key) => check(this.source[key], { field: DetailsField.ScanSource }));

    this.rows.forEach((row, author) => {
      AUTHOR_KEYS.forEach((key) => check(row[key], { field: DetailsField.Authors, author }));
    });

    this.partRows.forEach((row, part) => PART_KEYS.forEach((key) => check(row[key], { part })));
  }

  private static unwritable(text: string, limit: number): DetailsCheck | null {
    const control = [...text].some((character) => (
      character < ' ' && !CONTROLS_ALLOWED.includes(character)));

    if (control) {
      return DetailsCheck.ControlCharacter;
    }

    return [...text.replace(/\r\n?/g, '\n')].length > limit ? DetailsCheck.TooLong : null;
  }

  rebase(details: BookDetails): Rebased {
    const model = new DetailsModel(details);
    const { notes, authorsKept, lostParts } = rebaseState(this.state(), model.state());

    return {
      model, notes, authorsKept, lostParts,
    };
  }

  state(): DetailsState {
    return {
      text: this.text,
      source: this.source,
      rows: this.rows,
      partRows: this.partRows,
      start: this.start,
      reshaped: this.reshaped,
      reshape: (reshaped) => {
        this.reshaped = reshaped;
      },
    };
  }

  placeProblems(lines: readonly string[]): DetailsProblem[] {
    return placeProblems(lines, (id) => this.partRows.has(id));
  }

  change(version: string): DetailsChange {
    const { optional, year } = DetailsModel;
    const text = (field: DetailsField): string => this.value(field);
    const name = text(DetailsField.ArchiveName);

    const archive: Archive | null = name.trim() === '' ? null : {
      name,
      ...optional('fonds', text(DetailsField.Fonds)),
      ...optional('inventory', text(DetailsField.Inventory)),
      ...optional('file', text(DetailsField.File)),
    };

    const tags = this.languages();
    const { source } = this;

    const scanSource: DetailsScanSource | null = SCAN_SOURCE_KEYS.every((key) => source[key].trim() === '')
      ? null
      : {
        name: source[ScanSourceKey.Name],
        ...optional(ScanSourceKey.Url, source[ScanSourceKey.Url]),
        ...optional(ScanSourceKey.IdPattern, source[ScanSourceKey.IdPattern]),
        ...optional(ScanSourceKey.UrlTemplate, source[ScanSourceKey.UrlTemplate]),
      };

    const header: DetailsHeader = {
      place: text(DetailsField.Place),
      ...(archive ? { archive } : {}),
      title: text(DetailsField.Title),
      description: text(DetailsField.Description),
      yearFrom: year(text(DetailsField.YearFrom)),
      yearTo: year(text(DetailsField.YearTo)),
      ...(tags.length > 0 ? { language: tags } : {}),
      authors: this.rows.map((row): DetailsAuthor => ({
        name: row.name,
        email: row.email,
        ...optional(AuthorKey.Url, row.url),
        ...optional(AuthorKey.Role, row.role),
      })),
      license: text(DetailsField.License).trim(),
      ...optional(DetailsField.LicenseUrl, text(DetailsField.LicenseUrl)),
      ...(scanSource ? { scanSource } : {}),
    };

    const parts: Record<string, PartDetails> = {};

    this.partRows.forEach((row, id) => {
      const part: PartDetails = {
        title: row[PartDetail.Title],
        ...optional(PartDetail.Place, row[PartDetail.Place]),
        ...(row[PartDetail.YearFrom].trim() ? { yearFrom: year(row[PartDetail.YearFrom]) } : {}),
        ...(row[PartDetail.YearTo].trim() ? { yearTo: year(row[PartDetail.YearTo]) } : {}),
      };

      parts[id] = part;
    });

    return { version, header, parts };
  }

  private languages(): string[] {
    return this.value(DetailsField.Language).split(/[,\s]+/).filter((tag) => tag !== '');
  }

  private yearProblems(): [DetailsCheck, DetailsField][] {
    const fields = [DetailsField.YearFrom, DetailsField.YearTo];

    const problems: [DetailsCheck, DetailsField][] = fields
      .filter((field) => !YEAR.test(this.value(field).trim()))
      .map((field) => [DetailsCheck.WholeYear, field]);

    if (problems.length === 0
      && Number(this.value(DetailsField.YearFrom)) > Number(this.value(DetailsField.YearTo))) {
      problems.push([DetailsCheck.YearsOrder, DetailsField.YearFrom]);
    }

    return problems;
  }

  private partYearsProblem(row: PartRow, bookYears: boolean): DetailsCheck | null {
    const from = row[PartDetail.YearFrom].trim();
    const to = row[PartDetail.YearTo].trim();

    if (!from && !to) {
      return null;
    }

    if (!from || !to) {
      return DetailsCheck.PartYearsTogether;
    }

    if (!YEAR.test(from) || !YEAR.test(to)) {
      return DetailsCheck.WholeYear;
    }

    if (Number(from) > Number(to)) {
      return DetailsCheck.YearsOrder;
    }

    const first = Number(this.value(DetailsField.YearFrom));
    const last = Number(this.value(DetailsField.YearTo));
    const outside = Number(from) < first || Number(to) > last;

    return bookYears && outside ? DetailsCheck.PartYearsOutside : null;
  }

  private static shown(value: unknown): string {
    return value === undefined || value === null ? '' : String(value);
  }

  private static optional<K extends string>(key: K, text: string): Partial<Record<K, string>> {
    const value: Partial<Record<K, string>> = {};

    if (text.trim() !== '') {
      value[key] = text;
    }

    return value;
  }

  // WHY: NaN becomes null in JSON, which the validator refuses; problems() blocks the save first.
  private static year(text: string): number {
    return YEAR.test(text.trim()) ? Number(text) : Number.NaN;
  }
}

export default DetailsModel;
