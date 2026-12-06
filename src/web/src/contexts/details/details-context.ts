import { createContext } from 'preact';
import type {
  AuthorKey, DetailsField, PartDetail, ScanSourceKey,
} from '@models/details/details-types';

export enum DetailsPurpose {
  Edit = 'edit',
  Publishing = 'publishing',
}

export enum DetailsOutcome {
  Saved = 'saved',
  Unchanged = 'unchanged',
  Cancelled = 'cancelled',
}

export enum DetailsFocus {
  None = 'none',
  Title = 'title',
  Problem = 'problem',
  Reload = 'reload',
  Keep = 'keep',
  Back = 'back',
  AddAuthor = 'add-author',
  NewAuthor = 'new-author',
  MovedAuthor = 'moved-author',
  OtherLicense = 'other-license',
}

export interface DetailsFocusRequest {
  readonly target: DetailsFocus;
  readonly author: number;
  readonly tick: number;
}

export interface DetailsAuthorView {
  readonly name: string;
  readonly email: string;
  readonly url: string;
  readonly role: string;
  readonly credited: boolean;
}

export interface DetailsPartView {
  readonly id: string;
  readonly values: Readonly<Record<PartDetail, string>>;
  readonly fields: readonly string[];
}

export interface DetailsForm {
  readonly purpose: DetailsPurpose;
  readonly loading: boolean;
  readonly ready: boolean;
  readonly saving: boolean;
  readonly outdated: boolean;
  readonly changed: boolean;
  readonly asking: boolean;
  readonly about: string;
  readonly values: Readonly<Record<DetailsField, string>>;
  readonly licenseChoice: string;
  readonly otherLicense: string;
  readonly scanSource: Readonly<Record<ScanSourceKey, string>>;
  readonly scanSourceFilled: boolean;
  readonly scanSourceFlagged: boolean;
  readonly authors: readonly DetailsAuthorView[];
  readonly parts: readonly DetailsPartView[];
  readonly message: string;
  readonly notice: boolean;
  readonly top: readonly string[];
  readonly problems: Readonly<Record<string, readonly string[]>>;
  readonly notes: Readonly<Record<string, string>>;
  readonly focus: DetailsFocusRequest;
}

export interface Details {
  readonly form: DetailsForm | null;
  open(bookId: string, purpose: DetailsPurpose): Promise<DetailsOutcome>;
  edit(): void;
  setField(field: DetailsField, value: string): void;
  chooseLicense(value: string): void;
  setScanSource(key: ScanSourceKey, value: string): void;
  setAuthor(index: number, key: AuthorKey, value: string): void;
  setPart(id: string, key: PartDetail, value: string): void;
  addAuthor(): void;
  removeAuthor(index: number): void;
  moveAuthorUp(index: number): void;
  save(): void;
  reload(): void;
  cancel(): void;
  keepEditing(): void;
  discard(): void;
}

const DetailsContext = createContext<Details | null>(null);

export default DetailsContext;
