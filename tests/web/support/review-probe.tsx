import { fireEvent, screen } from '@testing-library/preact';
import type { ComponentChildren } from 'preact';
import { useRef } from 'preact/hooks';
import { useApp } from '@contexts/app';
import { NoticeProvider, useNotice } from '@contexts/notice';
import { ReviewProvider, useReview } from '@contexts/review';
import type { OpenBook } from '@typings/review-context';
import type { LeaveCheck } from '@contexts/app';
import { PartStatus } from '@domain/book';
import { onePart } from './books';

export interface ProbeProps {
  readonly bookLeave?: LeaveCheck | undefined;
}

const Act = ({ name, run }: { name: string; run: () => unknown }) => (
  <button
    type="button"
    onClick={() => {
      run();
    }}
  >
    {name}
  </button>
);

export const ReviewProbe = ({ bookLeave }: ProbeProps) => {
  const review = useReview();
  const { notice } = useNotice();
  const app = useApp();
  const keptRef = useRef<OpenBook | null>(null);
  const listedBooks = review.books.map((book) => `${book.name}:${book.done}/${book.records}`);

  return (
    <div>
      <p>{`entering: ${review.entering ? 'yes' : 'no'}`}</p>
      <p>{`listed: ${review.listed ? 'yes' : 'no'}`}</p>
      <p>{`books: ${listedBooks.join(', ')}`}</p>
      <p className="review-probe__book">{`book: ${review.bookId || '-'} at ${review.bookIndex}`}</p>
      <p>{`title: ${review.entry?.title ?? '-'}`}</p>
      <p>{`record: ${review.record?.id ?? '-'}`}</p>
      <p>{`scan: ${review.scanIndex}`}</p>
      <p>{`open: ${[...review.openParts].join(',')}`}</p>
      <p>{`done: ${[...review.done].join(',')}`}</p>
      <p>{`version: ${review.version}`}</p>
      <p>{`status p1: ${review.document?.part('p1')?.status ?? '-'}`}</p>
      <p>{`revealed: ${review.revealed ? `${review.revealed.index}#${review.revealed.tick}` : '-'}`}</p>
      <p>{`locked: ${review.locked ? 'yes' : 'no'}`}</p>
      <p>{`redrawn: ${review.redrawn}`}</p>
      <p>{`notice: ${notice ? `${notice.message}${notice.isError ? ' (error)' : ''}` : '-'}`}</p>
      <p>{`app error: ${app.error}`}</p>
      <p>{`page: ${app.page}`}</p>
      <p>{`name r1: ${review.document?.entries[0]?.record.fields.name ?? '-'}`}</p>
      <p>{`landed: ${review.landed ? `${review.landed.placed ? 'placed' : 'fresh'}#${review.landed.tick}` : '-'}`}</p>
      <Act name="list" run={() => review.loadList()} />
      <Act name="open a" run={() => review.openBook(0)} />
      <Act name="open b" run={() => review.openBook(1)} />
      <Act name="open c" run={() => review.openBook(2)} />
      <Act name="open d" run={() => review.openBook(3)} />
      <Act name="reopen" run={() => review.reopen()} />
      <Act name="choose b" run={() => review.chooseBook(1)} />
      <Act name="select r1" run={() => review.selectRecord(0)} />
      <Act name="select r2" run={() => review.selectRecord(1)} />
      <Act name="select r3" run={() => review.selectRecord(2)} />
      <Act name="show r3" run={() => review.showRecord(2)} />
      <Act name="tick r1" run={() => review.setDone(0, true)} />
      <Act name="untick r1" run={() => review.setDone(0, false)} />
      <Act name="p1 done" run={() => review.setStatus('p1', PartStatus.Done)} />
      <Act name="take for a" run={() => review.takeDocument('a', onePart(), 'v9')} />
      <Act name="lock" run={() => review.setLocked(true)} />
      <Act name="unlock" run={() => review.setLocked(false)} />
      <Act name="guard" run={() => review.setBookLeaveCheck(bookLeave ?? null)} />
      <Act name="back" run={() => app.backToFolders()} />
      <Act
        name="keep book"
        run={() => {
          keptRef.current = review.openNow();
        }}
      />
      <Act
        name="take value"
        run={() => keptRef.current && review.takeValue(keptRef.current, { recordIndex: 0, key: 'fields.name', text: 'Ivan' }, 'v5')}
      />
      <Act name="redraw" run={() => review.redraw()} />
      <Act name="speak uk" run={() => app.saveSettings({ language: 'uk' })} />
    </div>
  );
};

export const ReviewProviders = ({ children }: { children: ComponentChildren }) => (
  <NoticeProvider><ReviewProvider>{children}</ReviewProvider></NoticeProvider>
);

// WHY: a probe's button, the test's own and named by it, not a word of the page: found by its name.
// eslint-disable-next-line reviewer/no-ui-wording
export const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
