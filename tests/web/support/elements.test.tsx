import { render } from '@testing-library/preact';
import { useEffect, useState } from 'preact/hooks';
import { describe, expect, it } from 'vitest';
import {
  allElements, findElement, getElement, queryElement,
} from './elements';

const List = ({ rows }: { rows: number }) => (
  <ul className="list">
    {Array.from({ length: rows }, (_, row) => <li key={row} className="list__row" />)}
  </ul>
);

const Late = () => {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    setTimeout(() => setShown(true), 10);
  }, []);

  return shown ? <p className="late" /> : null;
};

const closingCopy = () => {
  const copy = document.createElement('div');
  copy.setAttribute('data-closing', '');
  copy.innerHTML = '<ul class="list"><li class="list__row"></li></ul>';
  document.body.append(copy);

  return copy;
};

describe('getElement()', () => {
  it('finds the one element of a class, anywhere on the page', () => {
    render(<List rows={1} />);
    expect(getElement('.list__row').tagName).toBe('LI');
  });

  it('says which selector matched how many when there is not exactly one', () => {
    render(<List rows={2} />);
    expect(() => getElement('.list__row')).toThrow('2 elements on the page match .list__row, where one was expected');
    expect(() => getElement('.list__none')).toThrow('0 elements on the page match .list__none');
  });

  it('looks only inside the root it is given', () => {
    const { container } = render(
      <div>
        <List rows={1} />
        <p className="list__row" />
      </div>,
    );

    expect(getElement('.list__row', getElement('.list', container)).tagName).toBe('LI');
  });

  it('passes over the copy that what closed leaves while its exit plays', () => {
    const copy = closingCopy();
    render(<List rows={1} />);
    expect(getElement('.list__row').closest('[data-closing]')).toBeNull();
    copy.remove();
  });

  describe('queryElement()', () => {
    it('gives the one element, or null where there is none', () => {
      render(<List rows={1} />);
      expect(queryElement('.list__row')).not.toBeNull();
      expect(queryElement('.list__none')).toBeNull();
    });

    it('says which selector matched how many when there are several', () => {
      render(<List rows={3} />);
      expect(() => queryElement('.list__row')).toThrow('3 elements on the page match .list__row, where at most one was expected');
    });
  });

  describe('allElements()', () => {
    it('gives every element of a class, and none of a closing copy', () => {
      const copy = closingCopy();
      render(<List rows={2} />);
      expect(allElements('.list__row')).toHaveLength(2);
      expect(allElements('.list__none')).toEqual([]);
      copy.remove();
    });
  });

  describe('findElement()', () => {
    it('waits for the element to come', async () => {
      render(<Late />);
      expect(queryElement('.late')).toBeNull();
      expect((await findElement('.late')).tagName).toBe('P');
    });
  });
});
