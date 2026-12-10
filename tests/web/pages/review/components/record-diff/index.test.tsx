import { screen } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import { type DiffRow, ValueKind } from '@domain/record-diff';
import RecordDiffView, { DiffSide, RecordDiffSingle } from '@pages/review/components/record-diff';
import { reviewingAppState } from '../../../../support/app-state';
import renderApp from '../../../../support/render-app';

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

const draw = (ui: preact.ComponentChildren) => renderApp(ui, { state: reviewingAppState() });

const pair = (rows: readonly DiffRow[], onlyChanged = false) => draw(
  <RecordDiffView rows={rows} before={MINE} after={THEIRS} onlyChanged={onlyChanged} />,
);

const cells = (container: Element, side: DiffSide) => Array.from(
  container.querySelectorAll(`.record-diff__value--${side}`),
).map((cell) => cell.textContent);

describe('a record’s values side by side', () => {
  it('shows each value in both columns under their headings', () => {
    const { container } = pair(ROWS);
    expect(container.querySelector('.record-diff--pair')).not.toBeNull();

    expect(Array.from(container.querySelectorAll('.record-diff__heading')).map((heading) => heading.textContent))
      .toEqual(['Mine', 'In the repository']);

    expect(cells(container, DiffSide.Before)).toEqual(['1', 'Ivan', 'birth']);
    expect(cells(container, DiffSide.After)).toEqual(['1', 'Ivan Petrenko', 'birth']);
  });

  it('says a record’s type in the interface’s words', () => {
    const { container } = renderApp(
      <RecordDiffView rows={[row('type', 'birth', 'death')]} before={MINE} after={THEIRS} onlyChanged={false} />,
      { state: reviewingAppState(), language: 'uk' },
    );

    expect(cells(container, DiffSide.Before)).toEqual(['народження']);
    expect(cells(container, DiffSide.After)).toEqual(['смерть']);
  });

  it('marks the values that changed', () => {
    const { container } = pair(ROWS);
    const changed = Array.from(container.querySelectorAll('.record-diff__value--changed'));
    expect(changed.map((cell) => cell.textContent)).toEqual(['Ivan', 'Ivan Petrenko']);
  });

  it('shows only what changed when asked', () => {
    const { container } = pair(ROWS, true);

    expect(Array.from(container.querySelectorAll('.record-diff__label')).map((label) => label.textContent))
      .toEqual(['fields.name']);
  });

  it('shows every value when asked for what changed and nothing did', () => {
    const same = [row('no', '1', '1')];
    const { container } = pair(same, true);
    expect(container.querySelectorAll('.record-diff__label')).toHaveLength(1);
  });

  it('says a side removed the record', () => {
    const gone = { ...THEIRS, absent: true };
    draw(<RecordDiffView rows={ROWS} before={MINE} after={gone} onlyChanged={false} />);
    expect(screen.getByText('removed')).toHaveClass('record-diff__absent');
  });

  it('a side with no value shows a dash and is not tinted', () => {
    const { container } = pair([row('fields.name', '', 'Ivan')]);
    const [before] = container.querySelectorAll('.record-diff__value--before');
    expect(before).toHaveTextContent('—');
    expect(before).not.toHaveClass('record-diff__value--changed');
  });

  it('two values that read the same say what each is', () => {
    const hinted = row('year', '1946', '1946', { changed: true, hint: [ValueKind.Text, ValueKind.Number] });
    pair([hinted]);
    expect(screen.getByText('text → number')).toHaveClass('record-diff__hint');
  });

  it('draws the doubt marks of a field, and anything else as plain text', () => {
    const { container } = pair([row('fields.name', '', '__Ivan__'), row('scans', '', '__a__')]);
    const marks = container.querySelectorAll('.mark');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveClass('mark--uncertain');
    expect(screen.getByText('__a__')).toBeInTheDocument();
  });

  it('takes a class of its own', () => {
    const { container } = draw(
      <RecordDiffView
        rows={ROWS}
        before={MINE}
        after={THEIRS}
        onlyChanged={false}
        className="record-diff--description"
      />,
    );

    expect(container.querySelector('.record-diff')).toHaveClass('record-diff--pair', 'record-diff--description');
  });
});

describe('a record’s values in one column', () => {
  it('shows only the values the record has on that side', () => {
    const rows = [row('no', '', '3'), row('fields.name', 'Ivan', '')];
    const { container } = draw(<RecordDiffSingle rows={rows} side={DiffSide.After} />);
    expect(container.querySelector('.record-diff--single')).not.toBeNull();

    expect(Array.from(container.querySelectorAll('.record-diff__label')).map((label) => label.textContent))
      .toEqual(['no']);

    expect(container.querySelector('.record-diff__value')).toHaveTextContent('3');
  });

  it('shows the record as it was before', () => {
    const rows = [row('no', '', '3'), row('fields.name', 'Ivan', '')];
    const { container } = draw(<RecordDiffSingle rows={rows} side={DiffSide.Before} />);
    expect(container.querySelector('.record-diff__value')).toHaveTextContent('Ivan');
  });
});
