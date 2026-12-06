import { screen } from '@testing-library/preact';
import {
  describe, expect, it, vi,
} from 'vitest';
import type { RecordHit as Hit } from '@domain/repository';
import translatorFor from '@i18n/translator-for';
import type { HitRow } from '@models/search/record-search-model';
import RecordHitText from '@models/search/record-hit-text';
import SearchFold from '@models/search/search-fold';
import RecordHit from '@pages/home/components/browse-dialog/record-hit';
import { atHome } from '../../../../support/app-state';
import renderApp from '../../../../support/render-app';
import { hit } from '../../../../support/search-results';

interface Options {
  words?: string;
  held?: boolean;
  busy?: boolean;
  downloading?: boolean;
  error?: string | null;
}

const show = (given: Hit, options: Options = {}) => {
  const words = SearchFold.words(options.words ?? 'Дунай');
  const text = new RecordHitText(translatorFor('en'), (iso) => iso.slice(0, 10));

  const row: HitRow = {
    key: RecordHitText.key(given),
    hit: given,
    lines: text.lines(given, words),
    downloading: options.downloading ?? false,
    error: options.error ?? null,
  };

  const onDownload = vi.fn();
  const onOpen = vi.fn();

  const view = renderApp(
    <ul>
      <RecordHit
        row={row}
        words={words}
        held={options.held ?? false}
        busy={options.busy ?? false}
        onDownload={onDownload}
        onOpen={onOpen}
      />
    </ul>,
    { state: atHome() },
  );

  return {
    ...view, onDownload, onOpen, row, item: view.container.querySelector('.browse__hit'),
  };
};

const within = (given: Hit, more: Partial<Hit>): Hit => ({ ...given, ...more });
const piece = (selector: string) => document.querySelector(selector);

describe('a record found by a name', () => {
  it('heads its line with the record\'s number, date and type', () => {
    const { row } = show(hit('b1', 'r1'));
    expect(piece('.browse__hit-headline')).toHaveTextContent(/^№ r1 · 11\.01\.1946 · /);
    expect(piece('.browse__hit-headline')).toHaveTextContent(row.lines.headline);
  });

  it('names the part of the book it is in', () => {
    show(hit('b1', 'r1'));
    expect(piece('.browse__hit-part')).toHaveTextContent('Народження');
  });

  it('names the part by its id when the part has no title', () => {
    show(within(hit('b1', 'r1'), { part: { id: 'births', title: '' } }));
    expect(piece('.browse__hit-part')).toHaveTextContent('births');
  });

  it('says quietly when the record is not reviewed', () => {
    show(hit('b1', 'r1'));
    expect(piece('.browse__hit-tag')).toHaveTextContent('not reviewed');
  });

  it('says nothing of review when the record is reviewed', () => {
    show(within(hit('b1', 'r1'), { review: 'accepted' }));
    expect(piece('.browse__hit-tag')).toBeNull();
  });

  it('says who wrote it, with the whole line as its title and the address beside it', () => {
    show(hit('b1', 'r1'));
    const text = piece('.browse__hit-text');
    expect(text?.textContent).toContain('Olena');
    expect(text).toHaveAttribute('title', text?.textContent ?? '');
    expect(screen.getByRole('button', { name: 'olena@example.org' })).toHaveClass('browse__hit-email');
  });

  it('shows no address when the line has none', () => {
    show(within(hit('b1', 'r1'), {
      written: { at: '2026-11-27T12:00:00.000Z', by: 'Olena', action: 'created' },
    }));

    expect(piece('.browse__hit-email')).toBeNull();
  });

  it('shows each value as its label and the value, a matched one marked as such', () => {
    show(hit('b1', 'r1'));
    const value = piece('.browse__hit-value');
    expect(value).toHaveTextContent('Child: Дунай Володя');
    expect(value).toHaveClass('browse__hit-value--matched');
    expect(piece('.browse__hit-label')).toHaveTextContent('Child:');
  });

  it('marks each word the search matched', () => {
    show(hit('b1', 'r1'));
    const marks = [...document.querySelectorAll('mark.browse__match')].map((mark) => mark.textContent);
    expect(marks).toEqual(['Дунай']);
  });

  it('draws a doubt mark as the transcript does, with the matched word marked inside it', () => {
    show(hit('b1', 'r1', '__Дунай__ Володя'));
    const doubt = piece('.mark.mark--uncertain');
    expect(doubt).toHaveAttribute('data-kind', 'uncertain');
    expect(doubt?.querySelector('mark.browse__match')).toHaveTextContent('Дунай');
  });

  it('draws an unreadable place without marking anything in it', () => {
    show(hit('b1', 'r1', 'Дунай [unreadable]'));
    const unreadable = piece('.mark.mark--unreadable');
    expect(unreadable).toHaveTextContent('[unreadable]');
    expect(unreadable?.querySelector('mark')).toBeNull();
  });

  it('shows what the repository says as text, never as markup', () => {
    show(hit('b1', 'r1', '<b>Дунай</b>'));
    expect(piece('.browse__hit-values b')).toBeNull();
    expect(piece('.browse__hit-value')).toHaveTextContent('Child: <b>Дунай</b>');
  });

  it('downloads its book on Download…, which says it opens at this record', async () => {
    const { user, onDownload, row } = show(hit('b1', 'r1'));
    const button = screen.getByRole('button', { name: 'Download…' });
    expect(button).toHaveAttribute('title', 'Choose a folder for this book; it opens at this record once it is there');
    await user.click(button);
    expect(onDownload).toHaveBeenCalledWith(row);
  });

  it('says it is downloading while it is', () => {
    show(hit('b1', 'r1'), { downloading: true });
    expect(screen.getByRole('button', { name: 'Downloading…' })).toBeInTheDocument();
  });

  it('offers Open only when its book is in a recent folder', async () => {
    show(hit('b1', 'r1'));
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument();
  });

  it('opens its book there on Open', async () => {
    const { user, onOpen, row } = show(hit('b1', 'r1'), { held: true });
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(onOpen).toHaveBeenCalledWith(row);
  });

  it('offers neither button while the search is busy', () => {
    show(hit('b1', 'r1'), { held: true, busy: true });
    expect(screen.getByRole('button', { name: 'Download…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Open' })).toBeDisabled();
  });

  it('says under it why its download failed', () => {
    show(hit('b1', 'r1'), { error: 'Nope.' });
    expect(piece('.browse__error')).toHaveTextContent('Nope.');
  });

  it('shows no failure line when nothing failed', () => {
    const { item } = show(hit('b1', 'r1'));
    expect(item?.querySelector('.browse__error')).not.toBeVisible();
  });
});
