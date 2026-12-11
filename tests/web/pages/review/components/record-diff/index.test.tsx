import { describe, expect, it } from 'vitest';
import { Language } from '@i18n/dictionary';
import { Translator } from '@i18n/translator';
import { type DiffRow, ValueKind } from '@domain/record-diff';
import RecordDiffView, { DiffSide, RecordDiffSingle } from '@pages/review/components/record-diff';
import { reviewingAppState } from '../../../../support/app-state';
import { allElements, getElement } from '../../../../support/elements';
import renderApp from '../../../../support/render-app';
import { t } from '../../../../support/words';

const row = (key: string, before: string, after: string, more: Partial<DiffRow> = {}): DiffRow => ({
  key, label: key, before, after, changed: before !== after, hint: null, ...more,
});

const ROWS: readonly DiffRow[] = [
  row('no', '1', '1'),
  row('fields.name', 'Ivan', '__Ivan__ Petrenko'),
  row('type', 'birth', 'birth'),
];

const MINE = { title: 'Mine', absent: false };
const THEIRS = { title: 'In the repository', absent: false };
const UKRAINIAN_TYPES = Translator.dictionaries[Language.Ukrainian].types;
const PLAIN_TEXT = '__a__';
const IVAN = 'Ivan';

const draw = (ui: preact.ComponentChildren) => renderApp(ui, { state: reviewingAppState() });

const pair = (rows: readonly DiffRow[], onlyChanged = false) => draw(
  <RecordDiffView rows={rows} before={MINE} after={THEIRS} onlyChanged={onlyChanged} />,
);

const cells = (side: DiffSide) => allElements(`.record-diff__value--${side}`)
  .map((cell) => cell.textContent);

const labels = () => allElements('.record-diff__label').map((label) => label.textContent);

describe('<RecordDiffView>', () => {
  it('shows each value in both columns under their headings, and marks the values that changed', () => {
    pair(ROWS);
    expect(getElement('.record-diff--pair')).toBeInTheDocument();
    expect(allElements('.record-diff__heading').map((heading) => heading.textContent)).toEqual([MINE.title, THEIRS.title]);
    expect(cells(DiffSide.Before)).toEqual(['1', 'Ivan', 'birth']);
    expect(cells(DiffSide.After)).toEqual(['1', 'Ivan Petrenko', 'birth']);

    expect(allElements('.record-diff__value--changed').map((cell) => cell.textContent))
      .toEqual(['Ivan', 'Ivan Petrenko']);
  });

  it('says a record’s type in the interface’s words', () => {
    renderApp(
      <RecordDiffView rows={[row('type', 'birth', 'death')]} before={MINE} after={THEIRS} onlyChanged={false} />,
      { state: reviewingAppState(), language: 'uk' },
    );

    expect(cells(DiffSide.Before)).toEqual([UKRAINIAN_TYPES.birth]);
    expect(cells(DiffSide.After)).toEqual([UKRAINIAN_TYPES.death]);
  });

  it('shows only what changed when asked, and every value when asked for what changed and nothing did', () => {
    const { unmount } = pair(ROWS, true);
    expect(labels()).toEqual(['fields.name']);
    unmount();
    pair([row('no', '1', '1')], true);
    expect(labels()).toHaveLength(1);
  });

  it('says a side removed the record', () => {
    const gone = { ...THEIRS, absent: true };
    draw(<RecordDiffView rows={ROWS} before={MINE} after={gone} onlyChanged={false} />);
    expect(getElement('.record-diff__absent').textContent).toBe(t('diffRemoved'));
  });

  it('a side with no value shows a dash and is not tinted', () => {
    pair([row('fields.name', '', 'Ivan')]);
    const before = getElement('.record-diff__value--before');
    expect(before.textContent).toBe('—');
    expect(before).not.toHaveClass('record-diff__value--changed');
  });

  it('two values that read the same say what each is', () => {
    const hinted = row('year', '1946', '1946', { changed: true, hint: [ValueKind.Text, ValueKind.Number] });
    pair([hinted]);
    expect(getElement('.record-diff__hint').textContent).toBe(t('diffHint', { before: t('kindText'), after: t('kindNumber') }));
  });

  it('draws the doubt marks of a field, and anything else as plain text', () => {
    pair([row('fields.name', '', '__Ivan__'), row('scans', '', PLAIN_TEXT)]);
    const marks = allElements('.mark');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveClass('mark--uncertain');
    expect(allElements('.record-diff__value--after')[1]?.textContent).toBe(PLAIN_TEXT);
  });

  it('takes a class of its own', () => {
    draw(
      <RecordDiffView
        rows={ROWS}
        before={MINE}
        after={THEIRS}
        onlyChanged={false}
        className="record-diff--description"
      />,
    );

    expect(getElement('.record-diff')).toHaveClass('record-diff--pair', 'record-diff--description');
  });

  describe('<RecordDiffSingle>', () => {
    it('shows only the values the record has on that side', () => {
      const rows = [row('no', '', '3'), row('fields.name', 'Ivan', '')];
      draw(<RecordDiffSingle rows={rows} side={DiffSide.After} />);
      expect(getElement('.record-diff--single')).toBeInTheDocument();
      expect(labels()).toEqual(['no']);
      expect(getElement('.record-diff__value').textContent).toBe('3');
    });

    it('shows the record as it was before', () => {
      const rows = [row('no', '', '3'), row('fields.name', IVAN, '')];
      draw(<RecordDiffSingle rows={rows} side={DiffSide.Before} />);
      expect(getElement('.record-diff__value').textContent).toBe(IVAN);
    });
  });
});
