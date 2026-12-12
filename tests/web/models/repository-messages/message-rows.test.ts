import { describe, expect, it } from 'vitest';
import type { RepositoryMessage } from '@typings/repository-messages';
import {
  countUnseen, hasUnseenImportant, keepSeen, messageKey, messageRows, toSeenMessages, unseenKeys,
} from '@models/repository-messages/message-rows';
import LineDates from '@models/line-dates';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';

const HEDGEHOG = { address: 'https://ged.example.org', name: 'Hedgehog' };
const ARCHIVE = { address: 'https://archive.example.org', name: 'Archive' };

const message = (id: string, more: Partial<RepositoryMessage> = {}): RepositoryMessage => ({
  repository: HEDGEHOG,
  id,
  at: '2026-12-10T09:00:00.000Z',
  by: 'Admin',
  title: `Title ${id}`,
  text: `Text ${id}`,
  important: false,
  seen: false,
  ...more,
});

describe('MessageRows', () => {
  describe('messageKey()', () => {
    it('a message is told by its repository and its id: two repositories may use one id', () => {
      expect(messageKey(message('m1'))).not.toBe(messageKey(message('m1', { repository: ARCHIVE })));
      expect(messageKey(message('m1'))).toBe(messageKey(message('m1')));
    });
  });

  describe('countUnseen()', () => {
    it('counts the messages not seen', () => {
      expect(countUnseen([])).toBe(0);
      expect(countUnseen([message('a'), message('b', { seen: true }), message('c')])).toBe(2);
    });
  });

  describe('hasUnseenImportant()', () => {
    it('is true only for a message that is important and not seen', () => {
      expect(hasUnseenImportant([message('a'), message('b', { important: true, seen: true })])).toBe(false);
      expect(hasUnseenImportant([message('a'), message('b', { important: true })])).toBe(true);
    });
  });

  describe('unseenKeys()', () => {
    it('names the messages not seen', () => {
      const keys = unseenKeys([message('a'), message('b', { seen: true }), message('c', { repository: ARCHIVE })]);

      expect(keys).toEqual(new Set([messageKey(message('a')), messageKey(message('c', { repository: ARCHIVE }))]));
    });
  });

  describe('keepSeen()', () => {
    it('marks as seen what was seen meanwhile, and leaves the rest as it came', () => {
      const read = [message('a'), message('b'), message('c', { seen: true })];
      const kept = keepSeen(read, new Set([messageKey(message('b'))]));

      expect(kept.map((each) => each.seen)).toEqual([false, true, true]);
      expect(kept[0]).toBe(read[0]);
    });
  });

  describe('toSeenMessages()', () => {
    it('lists the ids not seen under the address of their repository', () => {
      const marks = toSeenMessages([
        message('a'), message('b', { seen: true }), message('c', { repository: ARCHIVE }), message('d'),
      ]);

      expect(marks).toEqual({ [HEDGEHOG.address]: ['a', 'd'], [ARCHIVE.address]: ['c'] });
    });

    it('is empty when everything is seen', () => {
      expect(toSeenMessages([message('a', { seen: true })])).toEqual({});
    });
  });

  describe('messageRows()', () => {
    const english = new Translator(Language.English);

    it('says for each message its repository, its sender, its title and its text as they are', () => {
      const text = 'Line one\nLine <b>two</b>';
      const [row] = messageRows([message('a', { text, important: true })], new Set(), english);

      expect(row).toMatchObject({
        key: messageKey(message('a')), repository: 'Hedgehog', by: 'Admin', title: 'Title a', text, important: true,
      });
    });

    it('keeps the order it is given', () => {
      const rows = messageRows([message('b'), message('a')], new Set(), english);

      expect(rows.map((row) => row.title)).toEqual(['Title b', 'Title a']);
    });

    it('writes the date in the language of the page', () => {
      const at = '2020-03-04T12:00:00.000Z';
      const [inEnglish] = messageRows([message('a', { at })], new Set(), english);
      const [inUkrainian] = messageRows([message('a', { at })], new Set(), new Translator(Language.Ukrainian));

      expect(inEnglish?.date).toBe(new LineDates(english).format(at));
      expect(inUkrainian?.date).toBe(new LineDates(new Translator(Language.Ukrainian)).format(at));
      expect(inEnglish?.date).not.toBe(inUkrainian?.date);
    });

    it('marks a message unseen when it is not seen, or was not when the list was opened', () => {
      const rows = messageRows(
        [message('a'), message('b', { seen: true }), message('c', { seen: true })],
        new Set([messageKey(message('c'))]),
        english,
      );

      expect(rows.map((row) => row.unseen)).toEqual([true, false, true]);
    });
  });
});
