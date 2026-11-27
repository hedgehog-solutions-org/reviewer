import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  MarkedText, MarkKind, type MarkupNode, type Segment,
} from '../src/web/assets/ts/domain/marked-text.js';

const { parse, serialize } = MarkedText;

test('parse splits the three marks', () => {
  assert.deepEqual(parse('зав. __Слабко__, підпис ~~Сират~~ і [unreadable].'), [
    { kind: MarkKind.Text, text: 'зав. ' },
    { kind: MarkKind.Uncertain, text: 'Слабко' },
    { kind: MarkKind.Text, text: ', підпис ' },
    { kind: MarkKind.Guess, text: 'Сират' },
    { kind: MarkKind.Text, text: ' і ' },
    { kind: MarkKind.Unreadable, text: '[unreadable]' },
    { kind: MarkKind.Text, text: '.' },
  ]);
});

test('plain text is one segment; empty string is none', () => {
  assert.deepEqual(parse('Бугай Олег (ч)'), [{ kind: MarkKind.Text, text: 'Бугай Олег (ч)' }]);
  assert.deepEqual(parse(''), []);
});

test('round trip is exact', () => {
  [
    '', 'a', '__a__', '~~a~~b', '[unreadable]', '__abc', 'a_b', '~~', '____',
    '__a__ __b__', 'x ~~y~~ __z__ [unreadable] w', '__a ~~b~~ c__',
  ].forEach((text) => assert.equal(serialize(parse(text)), text));
});

test('unmatched marks stay plain text', () => {
  ['__abc', 'a_b', '~~', '____'].forEach((text) => {
    assert.deepEqual(parse(text), [{ kind: MarkKind.Text, text }]);
  });
});

test('serialize drops empty segments and demotes an edited unreadable', () => {
  const empty: Segment[] = [{ kind: MarkKind.Uncertain, text: '' }, { kind: MarkKind.Text, text: 'a' }];
  assert.equal(serialize(empty), 'a');
  assert.equal(serialize([{ kind: MarkKind.Unreadable, text: 'Петро' }]), 'Петро');
});

test('count', () => {
  assert.equal(MarkedText.count('__a__ ~~b~~ [unreadable] c'), 3);
  assert.equal(MarkedText.count('Бугай?'), 0);
});

test('normalise keeps single spaces and trims the ends', () => {
  assert.equal(MarkedText.normalise('  a \n b\t c  '), 'a b c');
});

// Minimal stand-ins for DOM nodes, as contenteditable can leave them.
const T = (text: string): MarkupNode => ({ nodeType: 3, textContent: text, childNodes: [] });
const E = (tag: string, children: MarkupNode[], kind?: MarkKind): MarkupNode => ({
  nodeType: 1,
  tagName: tag,
  childNodes: children,
  textContent: children.map((child) => child.textContent).join(''),
  classList: { contains: (name: string) => name === MarkedText.MARK_CLASS && kind !== undefined },
  dataset: kind === undefined ? {} : { kind },
});

test('fromDom reads marks at any depth', () => {
  const root = E('SPAN', [
    T('заявник '),
    E('B', [E('SPAN', [T('Бублейник')], MarkKind.Uncertain), T(' Нина')]),
  ]);
  assert.equal(serialize(MarkedText.fromDom(root)), 'заявник __Бублейник__ Нина');
});

test('fromDom turns line breaks into spaces and keeps formatting inside a mark as its text', () => {
  const root = E('SPAN', [
    T('a'), E('BR', []), E('DIV', [T('b')]), E('SPAN', [E('I', [T('c')])], MarkKind.Guess),
  ]);
  assert.equal(serialize(MarkedText.fromDom(root)).replace(/\s+/g, ' '), 'a b~~c~~');
});
