import { type Page, expect, test as base } from '@playwright/test';

const BOOK_ROUTES = [
  'sync/check', 'sync/undo', 'sync/resolve', 'sync/unlink', 'sync/remove', 'sync/send-again',
  'pull', 'push', 'publish', 'publish/adopt', 'duplicates',
  'records/[^/]+/history', 'parts/[^/]+/history', 'description/history', 'log',
];

const REPOSITORY_ROUTES = ['books', 'records', 'held', 'open', 'download', 'code', 'session'];

const UPDATE_ROUTES = ['check', 'download'];

// WHY: every route that reaches a repository or GitHub: a spec may ask neither.
export const REPOSITORY_ASKED = new RegExp(
  `^/api/(books/[^/]+/(${BOOK_ROUTES.join('|')})|repositories/(${REPOSITORY_ROUTES.join('|')})`
  + `|update/(${UPDATE_ROUTES.join('|')}))$`,
);

export const repositoryCalls = (page: Page): readonly string[] => {
  const asked: string[] = [];

  page.on('request', (sent) => {
    if (REPOSITORY_ASKED.test(new URL(sent.url()).pathname)) {
      asked.push(sent.url());
    }
  });

  return asked;
};

// WHY: every spec runs through this test, so none of them can reach a repository unnoticed.
export const test = base.extend<{ repositoryGuard: void }>({
  repositoryGuard: [async ({ page }, use) => {
    const asked = repositoryCalls(page);
    await use();
    expect(asked, 'nothing is asked of a repository').toEqual([]);
  }, { auto: true }],
});

export { expect };
