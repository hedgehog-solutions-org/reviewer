import { describe, expect, it } from 'vitest';

import { Match } from '@domain/search';
import SearchFold from '@models/search/search-fold';

const { fold, words } = SearchFold;

const finds = (query: string, value: string): boolean => SearchFold.finds(words(query), value);

describe('SearchFold', () => {
  it('the protocol\'s examples fold as the repository folds them', () => {
    expect(fold("Мар'ян")).toBe('марян');
    expect(['Іванъ', 'Иван', 'Йван'].map(fold)).toEqual(['иван', 'иван', 'иван']);
    expect(fold('Крыжановскій')).toBe(fold('Крижановський'));
    expect(fold('Сергей')).toBe(fold('Сергій'));
    expect(fold('Корнейчук')).toBe(fold('Корнійчук'));
    expect([fold('ü'), fold('й'), fold('ї'), fold('ё')]).toEqual(['u', 'и', 'и', 'е']);
  });

  it('names that differ in more than spelling are not found for one another', () => {
    [['Марья', 'Мария'], ['Микола', 'Николай'], ['Федір', 'Федор'], ['Олена', 'Елена']].forEach(([query, value]) => {
      expect(finds(query ?? '', value ?? '')).toBe(false);
    });
  });

  it('doubt marks are taken away and [unreadable] breaks the word', () => {
    expect(fold('Хлиборо__б__')).toBe('хлибороб');
    expect(fold('~~Сират~~ [unreadable]')).toBe('сират');
    expect(fold('Петр[unreadable]нко')).toBe('петр нко');
  });

  it('a lone doubt mark is ordinary text and breaks the word', () => {
    expect(fold('Дунай__Петро')).toBe('дунаи петро');
  });

  it('1. every apostrophe is dropped first', () => {
    ["Мар'ян", 'Мар`ян', 'Мар´ян', 'Мар’ян', 'Мар‘ян', 'Марʼян', 'Марʹян', 'Марʻян'].forEach((one) => {
      expect(fold(one)).toBe('марян');
    });
  });

  it('2 and 3. combining marks are dropped and the text is lower case', () => {
    expect(fold('Müller ПЁТР')).toBe('muller петр');
    expect(fold('Ї')).toBe('и');
  });

  it('4. a Latin look-alike in a word with Cyrillic letters is the Cyrillic letter', () => {
    expect(fold('Марiя')).toBe(fold('Марія'));
    expect(fold('Пeтpo Kовальчук')).toBe('петро ковалчук');
    expect(fold('Жaceopxykmthbi')).toBe('жасеорхукмтнви');
  });

  it('4. a word of Latin letters stays Latin', () => {
    expect(fold('aceopxykmthb Ж')).toBe('aceopxykmthb ж');
    expect(fold('Petro Ivan')).toBe('petro ivan');
  });

  it('5. old and foreign letters are merged into their modern ones', () => {
    expect(fold('Ѳедоръ Сѣменъ Ѵпатій')).toBe('федор семен ипатии');
    expect(fold('Євдокія Эмилия Ґудзь Ўладзімір Пётр')).toBe('евдокия емилия гудз уладзимир петр');
    expect(fold('Strauß STRAẞE Søren Æmilius Wałęsa')).toBe('strauss strasse soren aemilius walesa');
    expect(fold('Đorđe Łukasz')).toBe('dorde lukasz');
  });

  it('6. е before и is и before и', () => {
    expect(fold('Сергѣй')).toBe(fold('Сергій'));
    expect(fold('Андрей Матвей')).toBe(fold('Андрій Матвій'));
  });

  it('7. every other character breaks words', () => {
    expect(fold('Дунай-Петренко')).toBe('дунаи петренко');
    expect(fold('  с. Домоткань,  1946р. (№ 5) ')).toBe('с домоткан 1946р no 5');
    expect(fold('[unreadable]')).toBe('');
  });

  it('forms of one name are found for one another', () => {
    expect(['Марія', 'Мария', 'Марья'].map(fold)).toEqual(['мария', 'мария', 'маря']);
    expect(finds('Марія', 'Мария') && finds('Мария', 'Марія')).toBe(true);
    expect(finds('Марья', 'Марія')).toBe(false);
    expect(fold('Марія').startsWith(fold('Мари'))).toBe(true);
    expect(finds('Мари', 'Марія')).toBe(true);
    expect(finds('Сергей', 'Сергій') && finds('Сергій', 'Сергей')).toBe(true);
    expect(finds('Корнейчук', 'Корнійчук')).toBe(true);
    expect(finds('Микола', 'Николай')).toBe(false);
  });

  it('a search with no words finds nothing', () => {
    expect(SearchFold.finds([], 'Марія')).toBe(false);
  });

  it('a search finds a value only when every word asked starts one of its words', () => {
    expect(finds('марія бугай', 'Бугай Марія')).toBe(true);
    expect(finds('марія петро', 'Бугай Марія')).toBe(false);
  });

  it('the words of a query are folded, and words of fewer than two letters or digits are dropped', () => {
    expect(words('  і  Дунай Вол ')).toEqual(['дунаи', 'вол']);
    expect(words('а б в')).toEqual([]);
    expect(words('"*" () -')).toEqual([]);
    expect(words('Іа 12 ъа')).toEqual(['иа', '12']);
  });

  it('an apostrophe joins a query\'s word, it does not split it', () => {
    expect(words('аб`вг аб´вг')).toEqual(['абвг', 'абвг']);
  });

  it('a query is at least two letters a word and at most eight words', () => {
    expect([SearchFold.MIN_WORD, SearchFold.MAX_WORDS]).toEqual([2, 8]);
  });

  it('the words of a value a search matched are marked each, not the whole value', () => {
    expect(SearchFold.pieces('Бугай Марія Іванівна', words('бугай мар'))).toEqual([
      { text: 'Бугай', matched: true, close: false }, { text: ' ', matched: false, close: false },
      { text: 'Марія', matched: true, close: false }, { text: ' ', matched: false, close: false },
      { text: 'Іванівна', matched: false, close: false },
    ]);
  });

  it('an apostrophe is inside the word, and the old spelling matches the new', () => {
    expect(SearchFold.pieces("Мар'яна, Сергѣй", words('марян сергій'))).toEqual([
      { text: "Мар'яна", matched: true, close: false },
      { text: ', ', matched: false, close: false },
      { text: 'Сергѣй', matched: true, close: false },
    ]);
  });

  it('at a looser match a word that only fits is marked as close; one found as typed is not', () => {
    const pieces = SearchFold.pieces('Бугуй, Бугайченко, Багай', words('бугай'), Match.Typos);

    const marked = pieces.filter((piece) => piece.matched);
    expect(marked.map((piece) => [piece.text, piece.close])).toEqual([['Бугуй', true], ['Бугайченко', false]]);

    expect(SearchFold.pieces('Бугуй', words('бугай')).map((piece) => piece.matched)).toEqual([false]);
  });

  it('finds a value whose words fit every word asked at the match, and the same exactly at 100', () => {
    expect(SearchFold.finds(words('бугай петренко'), 'Петрунко Бугуй', Match.Typos)).toBe(true);
    expect(SearchFold.finds(words('бугай петренко'), 'Петрунко Бугуй')).toBe(false);
    expect(SearchFold.finds(words('бугай'), 'Багай', Match.LongShot)).toBe(false);
  });

  it('an empty value has no pieces', () => {
    expect(SearchFold.pieces('', words('бугай'))).toEqual([]);
  });

  describe('a word with a doubt mark inside it', () => {
    const shown = (value: string, query: string): string[] => SearchFold
      .segments(value, words(query))
      .map((segment) => `${segment.kind}:${segment.pieces.map((p) => (p.matched ? `[${p.text}]` : p.text)).join('')}`);

    it('is matched whole and marked in every piece of it', () => {
      expect(shown('Хлиборо__б__', 'хлибороб')).toEqual(['text:[Хлиборо]', 'uncertain:[б]']);
      expect(shown('Хлиборо__б__', 'хлиборо')).toEqual(['text:[Хлиборо]', 'uncertain:[б]']);
      expect(shown('Мар__ія__ Бугай', 'марія')).toEqual(['text:[Мар]', 'uncertain:[ія]', 'text: Бугай']);
      expect(shown('~~Іван~~ов, Петро', 'іванов')).toEqual(['guess:[Іван]', 'text:[ов], Петро']);
    });

    it('is broken by an unreadable mark, which is never marked itself', () => {
      expect(shown('Петр[unreadable]нко', 'петр')).toEqual(['text:[Петр]', 'unreadable:[unreadable]', 'text:нко']);
      expect(shown('Петр[unreadable]нко', 'нко')).toEqual(['text:Петр', 'unreadable:[unreadable]', 'text:[нко]']);
    });

    it('never matches the literal word of an unreadable mark', () => {
      expect(shown('[unreadable] Дунай', 'unreadable')).toEqual(['unreadable:[unreadable]', 'text: Дунай']);
    });

    it('a close word in it is close in every piece of it', () => {
      const close = SearchFold.segments('Буг__у__й', words('бугай'), Match.Typos)
        .flatMap((segment) => segment.pieces.map((piece) => piece.close));

      expect(close).toEqual([true, true, true]);
    });

    it('is nothing in an empty value', () => {
      expect(SearchFold.segments('', words('дунай'))).toEqual([]);
    });
  });
});
