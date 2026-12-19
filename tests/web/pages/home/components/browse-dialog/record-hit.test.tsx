import {
  describe, expect, it, vi,
} from 'vitest';
import { Match } from '@domain/search';
import type { RecordHit as Hit } from '@typings/repository';
import translatorFor from '@i18n/translator-for';
import type { ResultHit } from '@typings/search-context';
import RecordHitText from '@models/search/record-hit-text';
import SearchFold from '@models/search/search-fold';
import RecordHit from '@pages/home/components/browse-dialog/record-hit';
import { appState } from '../../../../support/app-state';
import { getElement, queryElement } from '../../../../support/elements';
import renderApp from '../../../../support/render-app';
import { hit } from '../../../../support/search-results';
import tipOf from '../../../../support/tips';
import { t } from '../../../../support/words';

const RECORD_NO = 'r1';
const DATE = '11.01.1946';
const PART_TITLE = 'Народження';
const WRITER = 'Olena';
const WRITER_EMAIL = 'olena@example.org';
const VALUE_LABEL = 'Child';
const VALUE = 'Дунай Володя';
const WORD = 'Дунай';
const CLOSE_WORD = 'Дунуй';
const DOUBTFUL_VALUE = '__Дунай__ Володя';
const UNREADABLE = '[unreadable]';
const MARKUP = '<b>Дунай</b>';
const FAILURE = 'Nope.';

interface Options {
  words?: string;
  match?: Match;
  held?: boolean;
  busy?: boolean;
  downloadable?: boolean;
  downloading?: boolean;
  error?: string | null;
}

const show = (given: Hit, options: Options = {}) => {
  const words = SearchFold.words(options.words ?? WORD);
  const text = new RecordHitText(translatorFor('en'), (iso) => iso.slice(0, 10));

  const onDownload = vi.fn();
  const onOpen = vi.fn();

  const row: ResultHit = {
    key: RecordHitText.key(given),
    part: given.part.title || given.part.id,
    lines: text.lines(given, words, options.match ?? Match.Exact),
    held: options.held ?? false,
    downloadable: options.downloadable ?? true,
    downloading: options.downloading ?? false,
    error: options.error ?? null,
    open: onOpen,
    download: onDownload,
  };

  const view = renderApp(
    <ul>
      <RecordHit
        hit={row}
        words={words}
        match={options.match ?? Match.Exact}
        busy={options.busy ?? false}
      />
    </ul>,
    { state: appState() },
  );

  return {
    ...view, onDownload, onOpen, row,
  };
};

const within = (given: Hit, more: Partial<Hit>): Hit => ({ ...given, ...more });
const piece = (selector: string) => queryElement(selector);

describe('<RecordHit>', () => {
  it('heads its line with the record\'s number and date, then its type and the part of the book it is in', () => {
    show(hit('b1', RECORD_NO));
    expect(piece('.browse__hit-headline')?.textContent).toBe(`№ ${RECORD_NO} · ${DATE}`);
    expect(piece('.browse__hit-type')?.textContent).toBe(t('recordTypeBirth'));
    expect(piece('.browse__hit-part')?.textContent).toBe(`${t('recordTypeBirth')} · ${PART_TITLE}`);
  });

  it('says the word once when the part is named as its records\' type', () => {
    const given = hit('b1', RECORD_NO);
    const named = t('recordTypeBirth').toUpperCase();
    show(within(given, { part: { ...given.part, title: named } }));
    expect(piece('.browse__hit-part')?.textContent).toBe(t('recordTypeBirth'));
  });

  it('shows its type on a tile: a birth, a marriage, a death, and any other or none as other', () => {
    const tileOf = (type?: string) => {
      const { unmount } = show(within(hit('b1', RECORD_NO), {
        record: type === undefined ? { id: RECORD_NO } : { id: RECORD_NO, type },
      }));

      const { className } = getElement('.browse__tile');
      unmount();

      return className;
    };

    expect(['birth', 'marriage', 'death', 'census', undefined].map(tileOf)).toEqual([
      'browse__tile browse__tile--birth', 'browse__tile browse__tile--marriage',
      'browse__tile browse__tile--death', 'browse__tile browse__tile--other',
      'browse__tile browse__tile--other',
    ]);
  });

  it('marks a word that only comes close as close, and says so with a sign whose tip explains it', () => {
    show(hit('b1', RECORD_NO, `${CLOSE_WORD} Володя`), { match: Match.Typos });
    const close = getElement('mark.browse__match');
    expect(close).toHaveClass('browse__match--close');
    expect(close.textContent).toBe(CLOSE_WORD);
    expect(getElement('.browse__close-sign')).toHaveAccessibleName(t('searchCloseTip'));
    expect(tipOf(getElement('.browse__close-sign'))).toBe(t('searchCloseTip'));
  });

  it('marks a word found as typed as found, and has no sign of closeness', () => {
    show(hit('b1', RECORD_NO), { match: Match.Typos });
    expect(getElement('mark.browse__match')).not.toHaveClass('browse__match--close');
    expect(piece('.browse__close-sign')).toBeNull();
  });

  it('says quietly when the record is not reviewed', () => {
    show(hit('b1', RECORD_NO));
    expect(piece('.browse__hit-tag')?.textContent).toBe(t('recordNotReviewed'));
  });

  it('says nothing of review when the record is reviewed', () => {
    show(within(hit('b1', RECORD_NO), { review: 'accepted' }));
    expect(piece('.browse__hit-tag')).toBeNull();
  });

  it('says who wrote it, with the whole line as its tip and no address', () => {
    show(hit('b1', RECORD_NO));
    const text = getElement('.browse__hit-text');
    expect(text.textContent).toContain(WRITER);
    expect(tipOf(text)).toBe(text.textContent);
    expect(document.body.textContent).not.toContain(WRITER_EMAIL);
  });

  it('shows each value as its label and the value, a matched one marked as such, with each word the search matched marked', () => {
    show(hit('b1', RECORD_NO));
    const value = getElement('.browse__hit-value');
    const marks = [...document.querySelectorAll('mark.browse__match')].map((mark) => mark.textContent);
    expect(value).toHaveTextContent(`${VALUE_LABEL}: ${VALUE}`);
    expect(value).toHaveClass('browse__hit-value--matched');
    expect(getElement('.browse__hit-label')).toHaveTextContent(`${VALUE_LABEL}:`);
    expect(marks).toEqual([WORD]);
  });

  it('draws a doubt mark as the transcript does, with the matched word marked inside it', () => {
    show(hit('b1', RECORD_NO, DOUBTFUL_VALUE));
    const doubt = getElement('.mark.mark--uncertain');
    expect(doubt).toHaveAttribute('data-kind', 'uncertain');
    expect(getElement('mark.browse__match', doubt)).toHaveTextContent(WORD);
  });

  it('draws an unreadable place without marking anything in it', () => {
    show(hit('b1', RECORD_NO, `${WORD} ${UNREADABLE}`));
    const unreadable = getElement('.mark.mark--unreadable');
    expect(unreadable).toHaveTextContent(UNREADABLE);
    expect(queryElement('mark', unreadable)).toBeNull();
  });

  it('shows what the repository says as text, never as markup', () => {
    show(hit('b1', RECORD_NO, MARKUP));
    expect(piece('.browse__hit-values b')).toBeNull();
    expect(getElement('.browse__hit-value')).toHaveTextContent(`${VALUE_LABEL}: ${MARKUP}`);
  });

  it('downloads its book on Download, which says it opens at this record', async () => {
    const { user, onDownload } = show(hit('b1', RECORD_NO));
    const button = getElement('.browse__download');
    expect(tipOf(button)).toBe(t('recordDownloadTitle'));
    await user.click(button);
    expect(onDownload).toHaveBeenCalledTimes(1);
  });

  it('says it is downloading while it is', () => {
    show(hit('b1', RECORD_NO), { downloading: true });
    expect(getElement('.browse__download').textContent).toBe(t('downloading'));
  });

  it('offers Open only when its book is in a recent folder', () => {
    show(hit('b1', RECORD_NO));
    expect(getElement('.browse__open')).toHaveAttribute('hidden');
  });

  it('opens its book there on Open', async () => {
    const { user, onOpen } = show(hit('b1', RECORD_NO), { held: true });
    expect(getElement('.browse__open')).not.toHaveAttribute('hidden');
    await user.click(getElement('.browse__open'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('a record of this computer has nothing to download: Open alone', () => {
    show(hit('b1', RECORD_NO), { held: true, downloadable: false });
    expect(piece('.browse__download')).toBeNull();
    expect(getElement('.browse__open')).toBeEnabled();
  });

  it('offers neither button while the search is busy', () => {
    show(hit('b1', RECORD_NO), { held: true, busy: true });
    expect(getElement('.browse__download')).toBeDisabled();
    expect(getElement('.browse__open')).toBeDisabled();
  });

  it('says under it why its download failed', () => {
    show(hit('b1', RECORD_NO), { error: FAILURE });
    expect(getElement('.browse__error').textContent).toBe(FAILURE);
  });

  it('shows no failure line when nothing failed', () => {
    show(hit('b1', RECORD_NO));
    expect(getElement('.browse__hit .browse__error')).not.toBeVisible();
  });
});
