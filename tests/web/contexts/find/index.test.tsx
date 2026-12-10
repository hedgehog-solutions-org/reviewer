import { render, screen } from '@testing-library/preact';
import { useMemo, useState } from 'preact/hooks';
import {
  beforeEach, describe, expect, it,
} from 'vitest';
import { DiscussionBadgeContext } from '@contexts/discussion/discussion-context';
import { FindProvider, useFind } from '@contexts/find';
import Direction from '@domain/direction';
import flush from '../../support/flush';
import mountReview from '../../support/mount-review';
import { press } from '../../support/review-probe';

const Probe = () => {
  const find = useFind();

  return (
    <div>
      <p>{`find: ${find.shown ? 'shown' : 'closed'}`}</p>
      <p>{`query: ${find.query}`}</p>
      <p>{`match: ${find.position}/${find.count}`}</p>
      <p>{`at: ${find.current ? `${find.current.record} ${find.current.key} ${find.current.start}` : '-'}`}</p>
      <button type="button" onClick={find.open}>find</button>
      <button type="button" onClick={find.close}>close</button>
      <button type="button" onClick={() => find.setQuery('a')}>look for a</button>
      <button type="button" onClick={() => find.setQuery('taras')}>look for taras</button>
      <button type="button" onClick={() => find.step(Direction.Forward)}>next</button>
      <button type="button" onClick={() => find.step(Direction.Back)}>previous</button>
    </div>
  );
};

const Discussed = () => {
  const [opened, setOpened] = useState(false);

  const badge = useMemo(() => ({
    summary: null, opened, toggle: () => setOpened(!opened),
  }), [opened]);

  return (
    <DiscussionBadgeContext.Provider value={badge}>
      <button type="button" onClick={badge.toggle}>discuss</button>
      <FindProvider><Probe /></FindProvider>
    </DiscussionBadgeContext.Provider>
  );
};

const mount = () => mountReview(<Discussed />);

beforeEach(() => document.getSelection()?.removeAllRanges());

describe('FindProvider', () => {
  it('finds nothing until it is opened, and nothing once closed', async () => {
    await mount();
    press('look for a');
    expect(screen.getByText('match: 0/0')).toBeInTheDocument();
    press('find');
    expect(screen.getByText('match: 1/8')).toBeInTheDocument();
    press('close');
    expect(screen.getByText('find: closed')).toBeInTheDocument();
    expect(screen.getByText('match: 0/0')).toBeInTheDocument();
  });

  it('a step selects the record of the match and opens its part; nothing else moves the record', async () => {
    await mount();
    press('find');
    press('look for taras');
    await flush();
    expect(screen.getByText('record: r3')).toBeInTheDocument();
    expect(screen.getByText('open: p2')).toBeInTheDocument();
    press('select r1');
    press('keep book');
    press('take value');
    await screen.findByText('name r1: Ivan');
    expect(screen.getByText('record: r1')).toBeInTheDocument();
    press('next');
    await flush();
    expect(screen.getByText('record: r3')).toBeInTheDocument();
  });

  it('a step goes to the next match in the order of the book, and round from the first to the last', async () => {
    await mount();
    press('find');
    press('look for a');
    press('next');
    expect(screen.getByText('at: 0 fields.name 2')).toBeInTheDocument();
    press('previous');
    press('previous');
    expect(screen.getByText('match: 8/8')).toBeInTheDocument();
  });

  it('opened again keeps its text and starts from the selected record', async () => {
    await mount();
    press('find');
    press('look for a');
    press('next');
    press('close');
    press('find');
    expect(screen.getByText('query: a')).toBeInTheDocument();
    expect(screen.getByText('match: 1/8')).toBeInTheDocument();
  });

  it('is not opened while the discussion covers the transcript, and closes when it does', async () => {
    await mount();
    press('find');
    expect(screen.getByText('find: shown')).toBeInTheDocument();
    press('discuss');
    expect(await screen.findByText('find: closed')).toBeInTheDocument();
    press('find');
    await flush();
    expect(screen.getByText('find: closed')).toBeInTheDocument();
  });

  it('cannot be read without its provider', () => {
    expect(() => render(<Probe />)).toThrow('useFind needs a FindProvider above it');
  });
});
