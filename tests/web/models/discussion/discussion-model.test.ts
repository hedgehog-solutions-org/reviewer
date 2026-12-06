import { describe, expect, it } from 'vitest';
import type { Comment, Person } from '@typings/discussion';
import DiscussionModel from '@models/discussion/discussion-model';

const OLENA: Person = { id: 'o', name: 'Olena' };
const OLENA_E: Person = { id: 'oe', name: 'Olena Example' };
const BOHDAN: Person = { id: 'b', name: 'Bohdan' };

const comment = (
  id: string,
  parent: string | null = null,
  more: Partial<Comment> = {},
): Comment => ({
  id,
  parent,
  author: OLENA,
  at: '2026-12-01T10:00:00Z',
  text: id,
  mentions: [],
  via: 'app',
  removed: false,
  ...more,
});

describe('the discussion model', () => {
  it('draws each answer under the comment it answers, each thread oldest first', () => {
    const placed = DiscussionModel.threads([
      comment('a'), comment('b'), comment('a1', 'a'), comment('a1x', 'a1'), comment('b1', 'b'), comment('a2', 'a'),
    ]);

    expect(placed.map(({ comment: one, depth }) => `${one.id}:${depth}`))
      .toEqual(['a:0', 'a1:1', 'a1x:2', 'a2:1', 'b:0', 'b1:1']);
  });

  it('starts a thread with an answer whose comment is not there, and indents no deeper than its limit', () => {
    const deep = Array.from({ length: 9 }, (_, index) => comment(`d${index}`, index === 0 ? null : `d${index - 1}`));
    const placed = DiscussionModel.threads([comment('lost', 'nowhere'), ...deep]);

    expect(placed[0]).toMatchObject({ comment: { id: 'lost' }, depth: 0 });
    expect(Math.max(...placed.map((one) => one.depth))).toBe(DiscussionModel.MAX_DEPTH);
  });

  it('takes as new the newest comments others wrote, as many as are unread', () => {
    const comments = [
      comment('1', null, { author: BOHDAN }), comment('2'), comment('3', null, { author: BOHDAN }),
      comment('4', null, { author: BOHDAN, removed: true }), comment('5', null, { author: BOHDAN }),
    ];

    expect([...DiscussionModel.fresh(comments, 2, 'o')]).toEqual(['3', '5']);
    expect(DiscussionModel.fresh(comments, 0, 'o').size).toBe(0);
    expect(DiscussionModel.fresh(comments, null, null).size).toBe(0);
  });

  it('follows the @ being typed at the caret', () => {
    expect(DiscussionModel.mentionQuery('Hi @Ol', 6)).toEqual({ start: 3, query: 'Ol' });
    expect(DiscussionModel.mentionQuery('@', 1)).toEqual({ start: 0, query: '' });
    expect(DiscussionModel.mentionQuery('@Olena Ex', 9)).toEqual({ start: 0, query: 'Olena Ex' });
    expect(DiscussionModel.mentionQuery('me@Ol', 5)).toBeNull();
    expect(DiscussionModel.mentionQuery('@Ol\nx', 5)).toBeNull();
    expect(DiscussionModel.mentionQuery('@ x', 3)).toBeNull();
    expect(DiscussionModel.mentionQuery('no tag', 6)).toBeNull();
  });

  it('offers the names that start with the query first, never the writer', () => {
    const people = [BOHDAN, OLENA, OLENA_E, { id: 'm', name: 'Maria Olenko' }];

    expect(DiscussionModel.matches(people, 'ol', 'b').map((one) => one.id)).toEqual(['o', 'oe', 'm']);
    expect(DiscussionModel.matches(people, '', 'o').map((one) => one.id)).toEqual(['b', 'oe', 'm']);
  });

  it('puts the chosen name in place of the query, and the caret after it', () => {
    expect(DiscussionModel.insertMention('Hi @Ol there', { start: 3, query: 'Ol' }, 6, OLENA_E))
      .toEqual({ text: 'Hi @Olena Example there', caret: 18 });
  });

  it('keeps the tags whose name is still in the text', () => {
    expect(DiscussionModel.keptMentions('@Olena and @Bohdan', [OLENA, OLENA_E, BOHDAN, OLENA]))
      .toEqual([OLENA, BOHDAN]);
  });

  it('cuts the text where it names the accounts it tags, the longest name first', () => {
    expect(DiscussionModel.segments('@Olena Example, see @Olena', [OLENA, OLENA_E])).toEqual([
      { text: '@Olena Example', mention: true },
      { text: ', see ', mention: false },
      { text: '@Olena', mention: true },
    ]);

    expect(DiscussionModel.segments('a (b)', [{ id: 'x', name: '(b)' }])).toEqual([{ text: 'a (b)', mention: false }]);
  });

  it('counts characters as the repository does', () => {
    expect(DiscussionModel.characters('я👍')).toBe(2);
  });
});
