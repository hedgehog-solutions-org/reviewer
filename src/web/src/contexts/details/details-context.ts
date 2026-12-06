import { createContext } from 'preact';
import type { Details } from '@typings/details-context';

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

const DetailsContext = createContext<Details | null>(null);

export default DetailsContext;
