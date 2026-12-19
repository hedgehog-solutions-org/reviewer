import type { RepositoryMessage, SeenMessages } from '@typings/repository-messages';
import type { Translator } from '@i18n/translator';
import LineDates from '../line-dates';

export interface MessageRow {
  readonly key: string;
  readonly repository: string;
  readonly date: string;
  readonly by: string;
  readonly title: string;
  readonly text: string;
  readonly important: boolean;
  readonly unseen: boolean;
}

export const messageKey = (message: RepositoryMessage): string => (
  `${message.repository.address} ${message.id}`
);

export const countUnseen = (messages: readonly RepositoryMessage[]): number => (
  messages.filter((message) => !message.seen).length
);

export const hasUnseenImportant = (messages: readonly RepositoryMessage[]): boolean => (
  messages.some((message) => message.important && !message.seen)
);

export const unseenImportant = (
  messages: readonly RepositoryMessage[],
): readonly RepositoryMessage[] => messages.filter((message) => message.important && !message.seen);

export const unseenKeys = (messages: readonly RepositoryMessage[]): ReadonlySet<string> => (
  new Set(messages.filter((message) => !message.seen).map(messageKey))
);

// WHY: what the person has seen since the list was read stays seen when it is read again.
export const keepSeen = (
  messages: readonly RepositoryMessage[],
  seenHere: ReadonlySet<string>,
): readonly RepositoryMessage[] => messages.map((message) => (
  seenHere.has(messageKey(message)) && !message.seen ? { ...message, seen: true } : message
));

export const toSeenMessages = (messages: readonly RepositoryMessage[]): SeenMessages => (
  messages.filter((message) => !message.seen).reduce<Record<string, string[]>>((marks, message) => {
    const { address } = message.repository;

    return { ...marks, [address]: [...(marks[address] ?? []), message.id] };
  }, {})
);

export const messageRows = (
  messages: readonly RepositoryMessage[],
  fresh: ReadonlySet<string>,
  i18n: Translator,
): readonly MessageRow[] => {
  const dates = new LineDates(i18n);

  return messages.map((message) => ({
    key: messageKey(message),
    repository: message.repository.name,
    date: dates.format(message.at),
    by: message.by,
    title: message.title,
    text: message.text,
    important: message.important,
    unseen: !message.seen || fresh.has(messageKey(message)),
  }));
};
