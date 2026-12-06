import { createContext } from 'preact';
import type { Publish } from '@typings/publish-context';

export enum PublishFocus {
  None = 'none',
  Repository = 'repository',
  Go = 'go',
  Again = 'again',
}

const PublishContext = createContext<Publish | null>(null);

export default PublishContext;
