import { render, waitFor } from '@testing-library/preact';
import { useMemo, useState } from 'preact/hooks';
import {
  beforeEach, describe, expect, it,
} from 'vitest';
import { DiscussionBadgeContext } from '@contexts/discussion/discussion-context';
import { FindProvider, useFind } from '@contexts/find';
import Direction from '@domain/direction';
import { getElement } from '../../support/elements';
import flush from '../../support/flush';
import mountReview from '../../support/mount-review';
import { findProbeReading, probeReading } from '../../support/probe-reading';
import { press } from '../../support/review-probe';

const Probe = () => {
  const find = useFind();

  return (
    <div>
      <p className="probe__shown">{find.shown ? 'shown' : 'closed'}</p>
      <p className="probe__query">{find.query}</p>
      <p className="probe__match">{`${find.position}/${find.count}`}</p>
      <p className="probe__at">{find.current ? `${find.current.record} ${find.current.key} ${find.current.start}` : '-'}</p>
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

const reading = (name: string) => getElement(`.probe__${name}`).textContent;
const reads = (name: string, text: string) => waitFor(() => expect(reading(name)).toBe(text));

const mount = () => mountReview(<Discussed />);

beforeEach(() => document.getSelection()?.removeAllRanges());

describe('<FindProvider>', () => {
  it('finds nothing until it is opened, and nothing once closed', async () => {
    await mount();
    press('look for a');
    expect(reading('match')).toBe('0/0');
    press('find');
    expect(reading('match')).toBe('1/8');
    press('close');
    expect(reading('shown')).toBe('closed');
    expect(reading('match')).toBe('0/0');
  });

  it('a step selects the record of the match and opens its part; nothing else moves the record', async () => {
    await mount();
    press('find');
    press('look for taras');
    await flush();
    expect(probeReading('record')).toBe('r3');
    expect(probeReading('open')).toBe('p2');
    press('select r1');
    press('keep book');
    press('take value');
    await findProbeReading('name r1', 'Ivan');
    expect(probeReading('record')).toBe('r1');
    press('next');
    await flush();
    expect(probeReading('record')).toBe('r3');
  });

  it('a step goes to the next match in the order of the book, and round from the first to the last', async () => {
    await mount();
    press('find');
    press('look for a');
    press('next');
    expect(reading('at')).toBe('0 fields.name 2');
    press('previous');
    press('previous');
    expect(reading('match')).toBe('8/8');
  });

  it('opened again keeps its text and starts from the selected record', async () => {
    await mount();
    press('find');
    press('look for a');
    press('next');
    press('close');
    press('find');
    expect(reading('query')).toBe('a');
    expect(reading('match')).toBe('1/8');
  });

  it('is not opened while the discussion covers the transcript, and closes when it does', async () => {
    await mount();
    press('find');
    expect(reading('shown')).toBe('shown');
    press('discuss');
    await reads('shown', 'closed');
    press('find');
    await flush();
    expect(reading('shown')).toBe('closed');
  });

  it('cannot be read without its provider', () => {
    expect(() => render(<Probe />)).toThrow('useFind needs a FindProvider above it');
  });
});
