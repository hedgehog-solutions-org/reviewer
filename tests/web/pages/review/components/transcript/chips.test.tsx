import { act, fireEvent, waitFor } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { CommitProvider, useCommit } from '@contexts/commit';
import { DetailsProvider } from '@contexts/details';
import { SyncProvider } from '@contexts/sync';
import { ChangeState } from '@domain/sync';
import Transcript from '@pages/review/components/transcript';
import { edited, statusChange, withChanges } from '../../../../support/commit-views';
import { getElement } from '../../../../support/elements';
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
      <p className="probe__commit" data-at={sheet ? (sheet.selected ?? '-') : undefined} />
      <button type="button" className="probe__select-status" onClick={() => select('status:p1')}>select status</button>
    </>
  );
};

const part = (id: string) => getElement(`.part[data-part="${id}"]`);
const card = (index: number) => getElement(`.record[data-record="${index}"]`);
const committedAt = () => getElement('.probe__commit').dataset.at;
const commitOpenAt = (at: string) => waitFor(() => expect(committedAt()).toBe(at));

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

  fireEvent.click(getElement('.part__head', part('p1')));
  await waitFor(() => expect(getElement('.record__sync', card(0))).toBeVisible());

  return mounted;
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.scrollBy = vi.fn();
});

afterEach(() => vi.restoreAllMocks());

describe('<Transcript>', () => {
  it('a record’s chip is a button that opens the commit dialog at its change', async () => {
    await mount();
    const chip = getElement<HTMLButtonElement>('.record__sync', card(0));
    expect(chip.type).toBe('button');

    await act(async () => {
      fireEvent.click(chip);
    });

    await commitOpenAt('record:r1');
  });

  it('a part’s chip opens the commit dialog at its status', async () => {
    await mount();

    await act(async () => {
      fireEvent.click(getElement('.part__sync', part('p1')));
    });

    await commitOpenAt('part:p1');
  });

  it('a part’s chip does not fold or unfold its part', async () => {
    await mount();

    await act(async () => {
      fireEvent.click(getElement('.part__sync', part('p1')));
    });

    expect(getElement('.part__head', part('p1'))).toHaveAttribute('aria-expanded', 'true');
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
      fireEvent.click(getElement('.record__sync', card(0)));
    });

    await commitOpenAt('record:r1');
    fireEvent.click(getElement('.probe__select-status'));
    await commitOpenAt('status:p1');
    expect(cards).toEqual([]);
  });
});
