import { render } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import Emphasised from '@components/emphasised';
import { allElements, getElement } from '../../support/elements';

const NAME = 'Archive';
const BEFORE = 'Publish to ';
const SENTENCE = `${BEFORE}${NAME}? ${NAME} is public.`;

describe('<Emphasised>', () => {
  it('sets the name apart where the sentence first has it, and leaves the sentence as it is', () => {
    const { container } = render(<p><Emphasised text={SENTENCE} strong={NAME} className="probe__name" /></p>);
    expect(container.textContent).toBe(SENTENCE);
    expect(allElements('strong.probe__name')).toHaveLength(1);
    expect(getElement('strong.probe__name').textContent).toBe(NAME);
    expect(getElement('strong.probe__name').previousSibling?.textContent).toBe(BEFORE);
  });

  it('sets nothing apart in a sentence that does not have the name, or when no name is given', () => {
    const { container, rerender } = render(<p><Emphasised text={SENTENCE} strong="Other" /></p>);
    expect(container.querySelector('strong')).toBeNull();
    rerender(<p><Emphasised text={SENTENCE} strong="" /></p>);
    expect(container.querySelector('strong')).toBeNull();
    expect(container.textContent).toBe(SENTENCE);
  });
});
