import {
  act, fireEvent, screen, waitFor,
} from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { CommitProvider, useCommit } from '@contexts/commit';
import { DetailsProvider } from '@contexts/details';
import { SyncProvider } from '@contexts/sync';
import { ChangeState } from '@domain/sync';
import Transcript from '@pages/review/components/transcript';
import { edited, statusChange, withChanges } from '../../../../support/commit-views';
import { ok } from '../../../../support/fake-http';
import mountReview from '../../../../support/mount-review';

const cards = vi.hoisted(() => [] as number[]);

// WHY: a record card is memo'd, so its head is drawn only when the card itself is drawn again.
vi.mock('@pages/review/components/transcript/record/record-head', async (original) => {
  const { default: RecordHead } = await original<typeof import('@pages/review/components/transcript/record/record-head')>();

  return {
    default: (props: Parameters<typeof RecordHead>[0]) => {
      cards.push(props.index);

      return RecordHead(props);
    },
  };
});

const VIEW = withChanges([
  edited('r1', { state: ChangeState.Rejected }),
  statusChange('p1', { state: ChangeState.Rejected }),
]);

const CommitShown = () => {
  const { sheet, select } = useCommit();

  return (
    <>
      <p>{`commit: ${sheet ? `open at ${sheet.selected ?? '-'}` : 'closed'}`}</p>
      <button type="button" onClick={() => select('status:p1')}>select status</button>
    </>
  );
};

const part = (id: string) => document.querySelector<HTMLElement>(`.part[data-part="${id}"]`)!;
const card = (index: number) => document.querySelector<HTMLElement>(`.record[data-record="${index}"]`)!;

const mount = async () => {
  const mounted = await mountReview(
    <SyncProvider>
      <DetailsProvider>
        <CommitProvider>
          <Transcript />
          <CommitShown />
        </CommitProvider>
      </DetailsProvider>
    </SyncProvider>,
    {
      routes: {
        'GET /api/books/a/sync': ok(VIEW),
        'POST /api/books/a/sync/check': ok(VIEW),
        'GET /api/repositories': ok({ repositories: [] }),
      },
    },
  );

  fireEvent.click(part('p1').querySelector('.part__head')!);
  await waitFor(() => expect(card(0).querySelector('.record__sync')).toBeVisible());

  return mounted;
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollBy = vi.fn();
});

afterEach(() => vi.restoreAllMocks());

describe('the chips of the transcript', () => {
  it('a record’s chip is a button that opens the commit dialog at its change', async () => {
    await mount();
    const chip = card(0).querySelector<HTMLButtonElement>('.record__sync')!;
    expect(chip.type).toBe('button');

    await act(async () => {
      fireEvent.click(chip);
    });

    expect(await screen.findByText('commit: open at record:r1')).toBeInTheDocument();
  });

  it('a part’s chip opens the commit dialog at its status', async () => {
    await mount();

    await act(async () => {
      fireEvent.click(part('p1').querySelector('.part__sync')!);
    });

    expect(await screen.findByText('commit: open at part:p1')).toBeInTheDocument();
  });

  it('a part’s chip does not fold or unfold its part', async () => {
    await mount();

    await act(async () => {
      fireEvent.click(part('p1').querySelector('.part__sync')!);
    });

    expect(part('p1').querySelector('.part__head')).toHaveAttribute('aria-expanded', 'true');
  });

  it('opening the dialog and a change of what it shows draw no record card again', async () => {
    await mount();

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0);
      });
    });

    cards.length = 0;

    await act(async () => {
      fireEvent.click(card(0).querySelector('.record__sync')!);
    });

    await screen.findByText('commit: open at record:r1');
    fireEvent.click(screen.getByRole('button', { name: 'select status' }));
    await screen.findByText('commit: open at status:p1');
    expect(cards).toEqual([]);
  });
});
