import type { RepositoryMessage } from '@typings/repository-messages';
import { ok } from './fake-http';

export const MESSAGES = 'GET /api/messages';
export const SEEN = 'POST /api/messages/seen';
export const HEDGEHOG = { address: 'https://ged.hedgehogsolutions.org', name: 'Hedgehog' };
export const ARCHIVE = { address: 'https://archive.example.org', name: 'Archive' };

export const titleOf = (id: string): string => `Title ${id}`;
export const textOf = (id: string): string => `Text of ${id}`;

export const message = (id: string, more: Partial<RepositoryMessage> = {}): RepositoryMessage => ({
  repository: HEDGEHOG,
  id,
  at: '2026-12-10T09:00:00.000Z',
  by: 'Admin',
  title: titleOf(id),
  text: textOf(id),
  important: false,
  seen: false,
  ...more,
});

export const served = (...messages: RepositoryMessage[]) => ok({ messages });
