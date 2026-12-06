import type { Comment, Person } from '@typings/discussion';

export interface Placed {
  readonly comment: Comment;
  readonly depth: number;
}

export interface MentionQuery {
  readonly start: number;
  readonly query: string;
}

export interface Segment {
  readonly text: string;
  readonly mention: boolean;
}

class DiscussionModel {
  static readonly MAX_TEXT = 5000;

  static readonly MAX_MENTIONS = 20;

  static readonly MAX_DEPTH = 6;

  private static readonly MAX_QUERY = 40;

  static threads(comments: readonly Comment[]): Placed[] {
    const ids = new Set(comments.map((comment) => comment.id));
    const answers = new Map<string | null, Comment[]>();

    comments.forEach((comment) => {
      const parent = comment.parent !== null && ids.has(comment.parent) ? comment.parent : null;
      answers.set(parent, [...answers.get(parent) ?? [], comment]);
    });

    const placed: Placed[] = [];
    const seen = new Set<string>();

    const walk = (parent: string | null, depth: number) => {
      (answers.get(parent) ?? []).forEach((comment) => {
        if (seen.has(comment.id)) {
          return;
        }

        seen.add(comment.id);
        placed.push({ comment, depth: Math.min(depth, DiscussionModel.MAX_DEPTH) });
        walk(comment.id, depth + 1);
      });
    };

    walk(null, 0);

    return placed;
  }

  static fresh(
    comments: readonly Comment[],
    unread: number | null,
    me: string | null,
  ): ReadonlySet<string> {
    if (!unread || unread <= 0) {
      return new Set();
    }

    const others = comments.filter((comment) => !comment.removed && comment.author.id !== me);

    return new Set(others.slice(-unread).map((comment) => comment.id));
  }

  static mentionQuery(text: string, caret: number): MentionQuery | null {
    const before = text.slice(0, caret);
    const start = before.lastIndexOf('@');

    if (start < 0 || (start > 0 && !/\s/.test(before.charAt(start - 1)))) {
      return null;
    }

    const query = before.slice(start + 1);

    if (query.length > DiscussionModel.MAX_QUERY || /[\n@]/.test(query) || /^\s/.test(query)) {
      return null;
    }

    return { start, query };
  }

  static matches(people: readonly Person[], query: string, me: string | null): Person[] {
    const wanted = query.toLocaleLowerCase();
    const others = people.filter((person) => person.id !== me);
    const starts = others.filter((person) => person.name.toLocaleLowerCase().startsWith(wanted));

    const contains = others.filter((person) => !starts.includes(person)
      && person.name.toLocaleLowerCase().includes(wanted));

    return [...starts, ...contains];
  }

  static insertMention(
    text: string,
    query: MentionQuery,
    caret: number,
    person: Person,
  ): { text: string; caret: number } {
    const inserted = `@${person.name} `;
    const after = text.slice(caret).replace(/^ /, '');

    return {
      text: `${text.slice(0, query.start)}${inserted}${after}`,
      caret: query.start + inserted.length,
    };
  }

  static keptMentions(text: string, tagged: readonly Person[]): Person[] {
    const kept = new Map<string, Person>();

    tagged.forEach((person) => {
      if (text.includes(`@${person.name}`)) {
        kept.set(person.id, person);
      }
    });

    return [...kept.values()].slice(0, DiscussionModel.MAX_MENTIONS);
  }

  static segments(text: string, mentions: readonly Person[]): Segment[] {
    const names = [...new Set(mentions.map((person) => `@${person.name}`))]
      .filter((name) => name.length > 1)
      .sort((a, b) => b.length - a.length);

    if (names.length === 0) {
      return [{ text, mention: false }];
    }

    const pattern = new RegExp(`(${names.map(DiscussionModel.quote).join('|')})`, 'g');

    return text.split(pattern).filter((piece) => piece !== '')
      .map((piece) => ({ text: piece, mention: names.includes(piece) }));
  }

  static characters(text: string): number {
    return [...text].length;
  }

  private static quote(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}

export default DiscussionModel;
